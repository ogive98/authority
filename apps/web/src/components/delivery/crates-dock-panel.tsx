"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  ADrawer,
  AEmptyState,
  AErrorState,
  AField,
  AForbiddenState,
  AInput,
  ASkeleton,
} from "@/components/a";
import {
  CRATE_SHEET_STATUS_LABELS,
  deleteCrateSheet,
  fetchCrateBoard,
  upsertCrateSheet,
  validateCrateSheet,
  type CrateBoard,
  type CrateBoardDriver,
  type CrateSheet,
} from "@/lib/delivery-crates";
import { softFieldLabel, softPanel, softSelect } from "@/lib/d294-ui";
import { cn } from "@/lib/utils";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; data: CrateBoard }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type Counts = {
  smallDeposited: number;
  smallLoaded: number;
  largeDeposited: number;
  largeLoaded: number;
};

type ExtraDriver = {
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
};

type PendingSheet = Counts & {
  date: string;
  employeeId: string;
  roundId?: string;
  notes?: string;
  queuedAt: string;
};

const PENDING_KEY = "authority:dlv-crates:pending:v1";

const EMPTY: Counts = {
  smallDeposited: 0,
  smallLoaded: 0,
  largeDeposited: 0,
  largeLoaded: 0,
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function readPending(): PendingSheet[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PendingSheet[]) : [];
  } catch {
    return [];
  }
}

function writePending(list: PendingSheet[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(PENDING_KEY, JSON.stringify(list));
}

function countsFromSheet(sheet: CrateSheet | null): Counts {
  return sheet
    ? {
        smallDeposited: sheet.smallDeposited,
        smallLoaded: sheet.smallLoaded,
        largeDeposited: sheet.largeDeposited,
        largeLoaded: sheet.largeLoaded,
      }
    : { ...EMPTY };
}

function total(counts: Counts): number {
  return (
    counts.smallDeposited +
    counts.smallLoaded +
    counts.largeDeposited +
    counts.largeLoaded
  );
}

function varianceBadge(value: number, expected: number) {  if (expected === 0 && value === 0) {
    return { tone: "neutral" as const, label: "—" };
  }
  if (value === expected) {
    return { tone: "success" as const, label: "conforme" };
  }
  const diff = value - expected;
  if (diff < 0) {
    return { tone: "warning" as const, label: `manque ${Math.abs(diff)}` };
  }
  return { tone: "info" as const, label: `+${diff}` };
}

function summarize(drivers: CrateBoardDriver[]): CrateBoard["summary"] {
  const sheets = drivers
    .map((driver) => driver.sheet)
    .filter((sheet): sheet is CrateSheet => sheet !== null);
  const expected = drivers.filter((driver) => driver.roundId !== null).length;
  const covered = new Set(sheets.map((sheet) => sheet.employeeId)).size;
  return {
    driversExpected: expected,
    driversCovered: covered,
    driversPending: Math.max(0, expected - covered),
    sheetsDraft: sheets.filter((sheet) => sheet.status === "DRAFT").length,
    sheetsValidated: sheets.filter((sheet) => sheet.status === "VALIDATED").length,
    smallDeposited: sheets.reduce((n, sheet) => n + sheet.smallDeposited, 0),
    largeDeposited: sheets.reduce((n, sheet) => n + sheet.largeDeposited, 0),
    smallLoaded: sheets.reduce((n, sheet) => n + sheet.smallLoaded, 0),
    largeLoaded: sheets.reduce((n, sheet) => n + sheet.largeLoaded, 0),
    varianceSheets: sheets.filter(
      (sheet) =>
        sheet.variance.smallDeposited !== 0 ||
        sheet.variance.largeDeposited !== 0 ||
        sheet.variance.smallLoaded !== 0 ||
        sheet.variance.largeLoaded !== 0,
    ).length,
  };
}

function Stepper({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1">
      <span className="text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
        {label}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label={`Diminuer ${label}`}
          disabled={disabled}
          onClick={() => onChange(Math.max(0, value - 1))}
          className="flex h-10 w-10 items-center justify-center rounded-[var(--a-radius-md)] border border-a-border bg-a-surface text-[length:var(--a-text-md)] text-a-fg-muted transition hover:text-a-fg disabled:opacity-40"
        >
          −
        </button>
        <input
          type="number"
          min={0}
          max={9999}
          inputMode="numeric"
          value={value}
          disabled={disabled}
          onChange={(e) => {
            const next = Number(e.target.value);
            onChange(Number.isFinite(next) ? Math.max(0, Math.min(9999, Math.trunc(next))) : 0);
          }}
          aria-label={label}
          className="a-input a-mono a-tabular h-10 w-16 px-1 text-center"
        />
        <button
          type="button"
          aria-label={`Augmenter ${label}`}
          disabled={disabled}
          onClick={() => onChange(Math.min(9999, value + 1))}
          className="flex h-10 w-10 items-center justify-center rounded-[var(--a-radius-md)] border border-a-border bg-a-surface text-[length:var(--a-text-md)] text-a-fg-muted transition hover:text-a-fg disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  );
}

export function CratesDockPanel() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [date, setDate] = useState(todayIso());
  const [drafts, setDrafts] = useState<Record<string, Counts>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [roundChoice, setRoundChoice] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState<ExtraDriver[]>([]);
  const [pending, setPending] = useState<PendingSheet[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pickEmployeeId, setPickEmployeeId] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);

  useEffect(() => {
    setPending(readPending());
  }, []);

  const load = useCallback(async (day: string) => {
    setState({ kind: "loading" });
    const res = await fetchCrateBoard(day);
    if (!res.ok) {
      setState(
        res.status === 403
          ? { kind: "forbidden", message: res.message }
          : { kind: "error", message: res.message },
      );
      return;
    }
    setState({ kind: "ok", data: res.data });
    const nextDrafts: Record<string, Counts> = {};
    const nextNotes: Record<string, string> = {};
    for (const driver of res.data.drivers) {
      if (!driver.employeeId) continue;
      nextDrafts[driver.employeeId] = countsFromSheet(driver.sheet);
      if (driver.sheet?.notes) nextNotes[driver.employeeId] = driver.sheet.notes;
    }
    setDrafts(nextDrafts);
    setNotes(nextNotes);
    setRoundChoice({});
    setErrors({});
    setExtra([]);
  }, []);

  useEffect(() => {
    void load(date);
  }, [load, date]);

  const board = state.kind === "ok" ? state.data : null;

  const cards = useMemo(() => {
    if (!board) return [];
    const seen = new Set(
      board.drivers
        .map((d) => d.employeeId)
        .filter((id): id is string => !!id),
    );
    const extraCards: CrateBoardDriver[] = extra
      .filter((e) => !seen.has(e.employeeId))
      .map((e) => ({
        employeeId: e.employeeId,
        employeeName: e.employeeName,
        employeeMatricule: e.employeeMatricule,
        roundId: null,
        roundLabel: "Hors tournée",
        roundStatus: null,
        sheet: null,
        previous: null,
      }));
    return [...board.drivers, ...extraCards];
  }, [board, extra]);

  function updateCounts(employeeId: string, partial: Partial<Counts>) {
    setDrafts((prev) => ({
      ...prev,
      [employeeId]: { ...(prev[employeeId] ?? EMPTY), ...partial },
    }));
  }

  function applySheetToBoard(sheet: CrateSheet) {
    setState((prev) => {
      if (prev.kind !== "ok") return prev;
      const exists = prev.data.drivers.some(
        (driver) => driver.employeeId === sheet.employeeId,
      );
      const drivers = exists
        ? prev.data.drivers.map((driver) =>
            driver.employeeId === sheet.employeeId ? { ...driver, sheet } : driver,
          )
        : [
            ...prev.data.drivers,
            {
              employeeId: sheet.employeeId,
              employeeName: sheet.employeeName,
              employeeMatricule: sheet.employeeMatricule,
              roundId: sheet.roundId,
              roundLabel: sheet.roundLabel ?? "Hors tournée",
              roundStatus: null,
              sheet,
              previous: null,
            },
          ];
      return {
        kind: "ok",
        data: { ...prev.data, drivers, summary: summarize(drivers) },
      };
    });
    setDrafts((prev) => ({ ...prev, [sheet.employeeId]: countsFromSheet(sheet) }));
    if (sheet.notes) {
      setNotes((prev) => ({ ...prev, [sheet.employeeId]: sheet.notes ?? "" }));
    }
  }

  function enqueueOffline(driver: CrateBoardDriver, employeeId: string) {
    const counts = drafts[employeeId] ?? EMPTY;
    const item: PendingSheet = {
      date,
      employeeId,
      roundId: driver.roundId ?? undefined,
      notes: notes[employeeId]?.trim() || undefined,
      ...counts,
      queuedAt: new Date().toISOString(),
    };
    const next = [
      ...readPending().filter(
        (p) => !(p.date === item.date && p.employeeId === item.employeeId),
      ),
      item,
    ];
    writePending(next);
    setPending(next);
  }

  async function save(driver: CrateBoardDriver, employeeId: string) {
    setBusyKey(employeeId);
    setActionError(null);
    setErrors((prev) => ({ ...prev, [employeeId]: "" }));
    const counts = drafts[employeeId] ?? EMPTY;
    const res = await upsertCrateSheet({
      date,
      employeeId,
      roundId: driver.roundId ?? undefined,
      notes: notes[employeeId]?.trim() || undefined,
      ...counts,
    });
    setBusyKey(null);
    if (!res.ok) {
      if (res.status === 0) {
        enqueueOffline(driver, employeeId);
        setErrors((prev) => ({
          ...prev,
          [employeeId]: "Hors-ligne : enregistré localement, à synchroniser.",
        }));
        return;
      }
      setErrors((prev) => ({ ...prev, [employeeId]: res.message }));
      return;
    }
    applySheetToBoard(res.data);
  }

  async function validate(driver: CrateBoardDriver, employeeId: string) {
    setBusyKey(employeeId);
    setActionError(null);
    setErrors((prev) => ({ ...prev, [employeeId]: "" }));
    let sheet = driver.sheet;
    if (!sheet || sheet.status === "DRAFT") {
      const counts = drafts[employeeId] ?? EMPTY;
      const saved = await upsertCrateSheet({
        date,
        employeeId,
        roundId: driver.roundId ?? undefined,
        notes: notes[employeeId]?.trim() || undefined,
        ...counts,
      });
      if (!saved.ok) {
        setBusyKey(null);
        if (saved.status === 0) {
          enqueueOffline(driver, employeeId);
          setErrors((prev) => ({
            ...prev,
            [employeeId]:
              "Hors-ligne : validation impossible hors réseau. Brouillon enregistré localement.",
          }));
          return;
        }
        setErrors((prev) => ({ ...prev, [employeeId]: saved.message }));
        return;
      }
      sheet = saved.data;
      applySheetToBoard(sheet);
    }
    if (sheet.status === "VALIDATED") {
      setBusyKey(null);
      return;
    }
    const res = await validateCrateSheet(sheet.id);
    setBusyKey(null);
    if (!res.ok) {
      setErrors((prev) => ({ ...prev, [employeeId]: res.message }));
      return;
    }
    applySheetToBoard(res.data);
  }

  async function cancelSheet(driver: CrateBoardDriver, employeeId: string) {
    if (!driver.sheet) return;
    setBusyKey(employeeId);
    const res = await deleteCrateSheet(driver.sheet.id);
    setBusyKey(null);
    if (!res.ok) {
      setErrors((prev) => ({ ...prev, [employeeId]: res.message }));
      return;
    }
    setState((prev) => {
      if (prev.kind !== "ok") return prev;
      const drivers = prev.data.drivers.map((d) =>
        d.employeeId === employeeId ? { ...d, sheet: null } : d,
      );
      return {
        kind: "ok",
        data: { ...prev.data, drivers, summary: summarize(drivers) },
      };
    });
    setDrafts((prev) => ({ ...prev, [employeeId]: { ...EMPTY } }));
    setNotes((prev) => ({ ...prev, [employeeId]: "" }));
  }

  async function syncPending() {
    if (pending.length === 0) return;
    setSyncBusy(true);
    setActionError(null);
    const remaining: PendingSheet[] = [];
    for (const item of pending) {
      const res = await upsertCrateSheet(item);
      if (!res.ok) remaining.push(item);
    }
    writePending(remaining);
    setPending(remaining);
    setSyncBusy(false);
    if (remaining.length === 0) {
      await load(date);
    } else {
      setActionError(
        `${remaining.length} feuille(s) n'ont pas pu être synchronisées.`,
      );
    }
  }

  function addExtra() {
    if (!board) return;
    const employee = board.employees.find((e) => e.id === pickEmployeeId);
    if (!employee) return;
    setExtra((prev) => [
      ...prev.filter((e) => e.employeeId !== employee.id),
      {
        employeeId: employee.id,
        employeeName: employee.displayName,
        employeeMatricule: employee.matricule,
      },
    ]);
    setDrafts((prev) => ({ ...prev, [employee.id]: { ...EMPTY } }));
    setDrawerOpen(false);
    setPickEmployeeId("");
  }

  function cardEmployee(driver: CrateBoardDriver): string | null {
    if (driver.employeeId) return driver.employeeId;
    if (driver.roundId) return roundChoice[driver.roundId] ?? null;
    return null;
  }

  const summary = board?.summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1">
            <span className={softFieldLabel}>Jour de quai</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value || todayIso())}
              className="a-input a-mono"
            />
          </label>
          <AButton
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setDate(todayIso())}
          >
            Aujourd&apos;hui
          </AButton>
          <AButton type="button" size="sm" variant="ghost" onClick={() => void load(date)}>
            Actualiser
          </AButton>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AButton type="button" size="sm" variant="ghost" onClick={() => window.print()}>
            Imprimer la feuille
          </AButton>
          <AButton type="button" size="sm" onClick={() => setDrawerOpen(true)}>
            Ajouter un livreur
          </AButton>
        </div>
      </div>

      {pending.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--a-radius-md)] border border-a-warning-border bg-a-warning-soft px-3 py-2">
          <span className="text-[length:var(--a-text-sm)] text-a-warning-fg">
            {pending.length} feuille(s) en attente de synchronisation (mode quai hors-ligne).
          </span>
          <AButton
            type="button"
            size="sm"
            variant="ghost"
            disabled={syncBusy}
            onClick={() => void syncPending()}
          >
            {syncBusy ? "Synchronisation…" : "Synchroniser"}
          </AButton>
        </div>
      ) : null}

      {actionError ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
          {actionError}
        </p>
      ) : null}

      {summary ? (
        <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {[
            {
              label: "Livreurs attendus",
              value: String(summary.driversExpected),
              hint: `${summary.driversCovered} feuille(s)`,
            },
            {
              label: "Feuilles validées",
              value: String(summary.sheetsValidated),
              hint: `${summary.sheetsDraft} brouillon(s)`,
            },
            {
              label: "Reste à saisir",
              value: String(summary.driversPending),
              hint: summary.driversPending > 0 ? "à contrôler" : "complet",
            },
            {
              label: "Caisses chargées",
              value: `${summary.smallLoaded} P · ${summary.largeLoaded} G`,
              hint: `${summary.smallDeposited} P · ${summary.largeDeposited} G déposées`,
            },
            {
              label: "Feuilles avec écart",
              value: String(summary.varianceSheets),
              hint: summary.varianceSheets > 0 ? "à expliquer" : "aucun écart",
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-raised px-3 py-2"
            >
              <dt className="text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                {item.label}
              </dt>
              <dd className="a-mono a-tabular text-[length:var(--a-text-lg)] font-medium text-a-fg">
                {item.value}
              </dd>
              <dd className="text-[11px] text-a-fg-muted">{item.hint}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {state.kind === "loading" ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <ASkeleton className="h-56 w-full" />
          <ASkeleton className="h-56 w-full" />
          <ASkeleton className="h-56 w-full" />
        </div>
      ) : null}
      {state.kind === "forbidden" ? <AForbiddenState message={state.message} /> : null}
      {state.kind === "error" ? (
        <AErrorState
          message={state.message}
          retryable
          onRetry={() => void load(date)}
        />
      ) : null}
      {state.kind === "ok" && cards.length === 0 ? (
        <AEmptyState
          title="Aucun livreur prévu"
          description="Créez une tournée ou ajoutez un livreur pour saisir les caisses du jour."
          actionLabel="Ajouter un livreur"
          onAction={() => setDrawerOpen(true)}
        />
      ) : null}

      {state.kind === "ok" && cards.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((driver, index) => {
            const employeeId = cardEmployee(driver);
            const sheet = driver.sheet;
            const validated = sheet?.status === "VALIDATED";
            const counts = employeeId
              ? drafts[employeeId] ?? countsFromSheet(sheet)
              : EMPTY;
            const ref = driver.previous ?? null;
            const refSmall = sheet?.smallRefDeposited ?? ref?.smallLoaded ?? 0;
            const refLarge = sheet?.largeRefDeposited ?? ref?.largeLoaded ?? 0;
            const refSmallLoaded = sheet?.smallRefLoaded ?? ref?.smallLoaded ?? 0;
            const refLargeLoaded = sheet?.largeRefLoaded ?? ref?.largeLoaded ?? 0;
            const referenceDate = sheet?.referenceDate ?? ref?.date ?? null;
            const depSmall = varianceBadge(counts.smallDeposited, refSmall);
            const depLarge = varianceBadge(counts.largeDeposited, refLarge);
            const loadSmall = varianceBadge(counts.smallLoaded, refSmallLoaded);
            const loadLarge = varianceBadge(counts.largeLoaded, refLargeLoaded);
            const key = employeeId ?? driver.roundId ?? `row-${index}`;
            const error = employeeId ? errors[employeeId] : undefined;
            const busy = employeeId !== null && busyKey === employeeId;

            return (
              <div
                key={key}
                className={cn(
                  softPanel,
                  validated && "border-a-success-border/60",
                  "space-y-3",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[length:var(--a-text-md)] font-medium text-a-fg">
                      {driver.employeeName}
                    </p>
                    <p className="text-[11px] text-a-fg-muted">
                      {driver.employeeMatricule ? (
                        <span className="a-mono">{driver.employeeMatricule}</span>
                      ) : (
                        "Livraison non rattachée à un salarié"
                      )}
                      {driver.roundLabel ? ` · ${driver.roundLabel}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {sheet ? (
                      <ABadge tone={validated ? "success" : "warning"}>
                        {CRATE_SHEET_STATUS_LABELS[sheet.status]}
                      </ABadge>
                    ) : (
                      <ABadge tone="neutral">À saisir</ABadge>
                    )}
                    {driver.previous ? (
                      <ABadge tone="info">
                        réf. J-1 · {driver.previous.date.slice(5)}
                      </ABadge>
                    ) : null}
                  </div>
                </div>

                {!employeeId && driver.roundId ? (
                  <label className="block space-y-1">
                    <span className={softFieldLabel}>Rattacher à un salarié</span>
                    <select
                      className={softSelect}
                      value={roundChoice[driver.roundId] ?? ""}
                      onChange={(e) =>
                        setRoundChoice((prev) => ({
                          ...prev,
                          [driver.roundId as string]: e.target.value,
                        }))
                      }
                    >
                      <option value="">— choisir —</option>
                      {board?.employees.map((employee) => (
                        <option key={employee.id} value={employee.id}>
                          {employee.matricule} · {employee.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface px-2.5 py-2">
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-a-fg-subtle">
                      Petit format
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <Stepper
                        label="Déposées"
                        value={counts.smallDeposited}
                        disabled={!employeeId || validated}
                        onChange={(next) =>
                          employeeId &&
                          updateCounts(employeeId, { smallDeposited: next })
                        }
                      />
                      <Stepper
                        label="Chargées"
                        value={counts.smallLoaded}
                        disabled={!employeeId || validated}
                        onChange={(next) =>
                          employeeId && updateCounts(employeeId, { smallLoaded: next })
                        }
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-a-fg-muted">
                      <span>
                        Déposées vs réf. <span className="a-mono">{refSmall}</span>
                      </span>
                      <ABadge tone={depSmall.tone}>{depSmall.label}</ABadge>
                      <span>
                        Chargées vs réf. <span className="a-mono">{refSmallLoaded}</span>
                      </span>
                      <ABadge tone={loadSmall.tone}>{loadSmall.label}</ABadge>
                    </div>
                  </div>

                  <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface px-2.5 py-2">
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-a-fg-subtle">
                      Grand format
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <Stepper
                        label="Déposées"
                        value={counts.largeDeposited}
                        disabled={!employeeId || validated}
                        onChange={(next) =>
                          employeeId &&
                          updateCounts(employeeId, { largeDeposited: next })
                        }
                      />
                      <Stepper
                        label="Chargées"
                        value={counts.largeLoaded}
                        disabled={!employeeId || validated}
                        onChange={(next) =>
                          employeeId && updateCounts(employeeId, { largeLoaded: next })
                        }
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-a-fg-muted">
                      <span>
                        Déposées vs réf. <span className="a-mono">{refLarge}</span>
                      </span>
                      <ABadge tone={depLarge.tone}>{depLarge.label}</ABadge>
                      <span>
                        Chargées vs réf. <span className="a-mono">{refLargeLoaded}</span>
                      </span>
                      <ABadge tone={loadLarge.tone}>{loadLarge.label}</ABadge>
                    </div>
                  </div>
                </div>

                {referenceDate ? (
                  <p className="text-[11px] text-a-fg-subtle">
                    Référence J-1 figée le {referenceDate} · total saisi{" "}
                    <span className="a-mono">{total(counts)}</span> caisses
                  </p>
                ) : null}

                <AField label="Note de quai">
                  <AInput
                    value={employeeId ? notes[employeeId] ?? "" : ""}
                    disabled={!employeeId || validated}
                    onChange={(e) =>
                      employeeId &&
                      setNotes((prev) => ({ ...prev, [employeeId]: e.target.value }))
                    }
                    placeholder="Caisse abîmée, manquante, retour client…"
                  />
                </AField>

                {!employeeId ? (
                  <p className="text-[11px] text-a-fg-muted">
                    Sélectionnez le salarié correspondant pour saisir la feuille.
                  </p>
                ) : null}

                {error ? (
                  <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-2 py-1 text-[11px] text-a-danger-fg">
                    {error}
                  </p>
                ) : null}

                {employeeId ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {!validated ? (
                      <>
                        <AButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void save(driver, employeeId)}
                        >
                          {busy ? "Enregistrement…" : "Enregistrer"}
                        </AButton>
                        <AButton
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() => void validate(driver, employeeId)}
                        >
                          Valider
                        </AButton>
                        {sheet ? (
                          <button
                            type="button"
                            className="text-[length:var(--a-text-sm)] text-a-fg-muted hover:text-a-danger-fg"
                            disabled={busy}
                            onClick={() => void cancelSheet(driver, employeeId)}
                          >
                            Annuler la feuille
                          </button>
                        ) : null}
                      </>
                    ) : (
                      <p className="text-[11px] text-a-fg-muted">
                        Validée {sheet?.validatedAt ? sheet.validatedAt.slice(0, 16).replace("T", " ") : ""} — figée
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      <ADrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Ajouter un livreur au quai"
        description="Rattachez la saisie à un salarié existant (tournée ou hors tournée)."
      >
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className={softFieldLabel}>Salarié</span>
            <select
              className={softSelect}
              value={pickEmployeeId}
              onChange={(e) => setPickEmployeeId(e.target.value)}
            >
              <option value="">— choisir —</option>
              {board?.employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.matricule} · {employee.displayName}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setDrawerOpen(false)}
            >
              Fermer
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={!pickEmployeeId}
              onClick={addExtra}
            >
              Ajouter
            </AButton>
          </div>
        </div>
      </ADrawer>
    </div>
  );
}

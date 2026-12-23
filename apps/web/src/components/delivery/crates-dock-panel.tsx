"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ABadge,
  AButton,
  ADrawer,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  ASkeleton,
} from "@/components/a";
import {
  CRATE_SHEET_STATUS_LABELS,
  fetchCrateBoard,
  validateCrateSheet,
  type CrateBoard,
  type CrateBoardDriver,
} from "@/lib/delivery-crates";
import { softFieldLabel, softPanel, softSelect } from "@/lib/d294-ui";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; data: CrateBoard }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function money(value: number, locale: string): string {
  return `${formatIntlDecimal(value, locale)} TND`;
}

export function CratesDockPanel({
  focus = null,
}: {
  /** AUTHORITY X quick entry: validate pending sheets or pick a driver sheet. */
  focus?: "validate" | "driver" | null;
}) {
  const locale = useIntlLocale();
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [date, setDate] = useState(todayIso());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(focus === "driver");
  const [pickEmployeeId, setPickEmployeeId] = useState("");
  const [pendingOnly, setPendingOnly] = useState(focus === "validate");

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
  }, []);

  useEffect(() => {
    void load(date);
  }, [load, date]);

  const board = state.kind === "ok" ? state.data : null;

  async function validate(driver: CrateBoardDriver) {
    if (!driver.sheet || driver.sheet.status === "VALIDATED") return;
    setBusyId(driver.sheet.id);
    setActionError(null);
    const res = await validateCrateSheet(driver.sheet.id);
    setBusyId(null);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    await load(date);
  }

  function openDriver(employeeId: string) {
    router.push(`/delivery/crates/${employeeId}`);
  }

  const summary = board?.summary;
  const visibleDrivers = board
    ? pendingOnly
      ? board.drivers.filter(
          (driver) => !driver.sheet || driver.sheet.status !== "VALIDATED",
        )
      : board.drivers
    : [];

  return (
    <div className="space-y-4">
      {focus ? (
        <p className="rounded-[var(--a-radius-md)] border border-a-info-border bg-a-info-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-info-fg">
          {focus === "validate"
            ? "Saisie éclair AUTHORITY X — seules les feuilles à valider sont affichées."
            : "Saisie éclair AUTHORITY X — choisissez le livreur pour ouvrir sa feuille."}
        </p>
      ) : null}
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
          <AButton type="button" size="sm" variant="ghost" onClick={() => setDate(todayIso())}>
            Aujourd&apos;hui
          </AButton>
          <AButton type="button" size="sm" variant="ghost" onClick={() => void load(date)}>
            Actualiser
          </AButton>
          <label className="flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
            <input
              type="checkbox"
              checked={pendingOnly}
              onChange={(e) => setPendingOnly(e.target.checked)}
            />
            À valider seulement
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AButton type="button" size="sm" variant="ghost" onClick={() => window.print()}>
            Imprimer
          </AButton>
          <AButton type="button" size="sm" onClick={() => setDrawerOpen(true)}>
            Ouvrir une fiche livreur
          </AButton>
        </div>
      </div>

      {actionError ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
          {actionError}
        </p>
      ) : null}

      {summary ? (
        <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-6">
          {[
            {
              label: "Livreurs attendus",
              value: String(summary.driversExpected),
              hint:
                summary.driversExpected > 0
                  ? `${summary.driversCovered}/${summary.driversExpected} couverts`
                  : "aucune tournée planifiée",
            },
            {
              label: "À saisir",
              value: String(summary.driversPending),
              hint: summary.driversPending > 0 ? "à contrôler" : "complet",
            },
            {
              label: "Saisies portail",
              value: String(summary.portalDrafts),
              hint: summary.portalDrafts > 0 ? "à confirmer" : "aucune",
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
            {
              label: "Manque valorisé",
              value: money(summary.missingValue, locale),
              hint: "retenue livreur",
            },
            {
              label: "Carburant saisi",
              value: `${summary.fuelLiters} L`,
              hint: money(summary.fuelAmount, locale),
            },
            {
              label: "Véhicules actifs",
              value: String(board?.vehicles.length ?? 0),
              hint: "pleins Flotte à la validation",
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
        <div className="space-y-2">
          <ASkeleton className="h-20 w-full" />
          <ASkeleton className="h-20 w-full" />
          <ASkeleton className="h-20 w-full" />
        </div>
      ) : null}
      {state.kind === "forbidden" ? <AForbiddenState message={state.message} /> : null}
      {state.kind === "error" ? (
        <AErrorState message={state.message} retryable onRetry={() => void load(date)} />
      ) : null}
      {board && board.drivers.length === 0 ? (
        <AEmptyState
          title="Aucun livreur prévu"
          description="Créez une tournée ou ouvrez directement la fiche d'un salarié."
          actionLabel="Ouvrir une fiche livreur"
          onAction={() => setDrawerOpen(true)}
        />
      ) : null}

      {board && board.drivers.length > 0 && visibleDrivers.length === 0 ? (
        <AEmptyState
          title="Toutes les feuilles sont validées"
          description="Décochez « À valider seulement » pour revoir la journée complète."
        />
      ) : null}

      {visibleDrivers.length > 0 ? (
        <div className="space-y-2">
          {visibleDrivers.map((driver, index) => {
            const sheet = driver.sheet;
            const validated = sheet?.status === "VALIDATED";
            const variance = sheet?.referenceDate
              ? sheet.variance.smallDeposited +
                sheet.variance.largeDeposited +
                sheet.variance.smallLoaded +
                sheet.variance.largeLoaded
              : 0;
            const key = driver.employeeId ?? driver.roundId ?? `row-${index}`;
            return (
              <div
                key={key}
                className={softPanel}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[length:var(--a-text-md)] font-medium text-a-fg">
                        {driver.employeeName}
                      </p>
                      {sheet ? (
                        <ABadge tone={validated ? "success" : "warning"}>
                          {CRATE_SHEET_STATUS_LABELS[sheet.status]}
                        </ABadge>
                      ) : (
                        <ABadge tone="neutral">À saisir</ABadge>
                      )}
                      {sheet?.source === "PORTAL" ? (
                        <ABadge tone="info">Portail</ABadge>
                      ) : null}
                      {sheet?.referenceDate && variance !== 0 ? (
                        <ABadge tone={variance < 0 ? "warning" : "info"}>
                          écart {variance > 0 ? "+" : ""}
                          {variance}
                        </ABadge>
                      ) : null}
                      {sheet && sheet.missing.value > 0 ? (
                        <ABadge tone="warning">manque {money(sheet.missing.value, locale)}</ABadge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-a-fg-muted">
                      {driver.employeeMatricule ? (
                        <span className="a-mono">{driver.employeeMatricule}</span>
                      ) : (
                        "salarié non rattaché"
                      )}
                      {driver.roundLabel ? ` · ${driver.roundLabel}` : ""}
                    </p>
                    {sheet ? (
                      <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Chargées <span className="a-mono">{sheet.smallLoaded} P · {sheet.largeLoaded} G</span>
                        {" · "}Déposées <span className="a-mono">{sheet.smallDeposited} P · {sheet.largeDeposited} G</span>
                        {sheet.kmDriven !== null ? (
                          <> {" · "}km <span className="a-mono">{sheet.kmDriven}</span></>
                        ) : null}
                        {sheet.fuelLiters !== null ? (
                          <> {" · "}carburant <span className="a-mono">{sheet.fuelLiters} L</span></>
                        ) : null}
                        {sheet.vehiclePlate ? (
                          <> {" · "}véhicule <span className="a-mono">{sheet.vehiclePlate}</span></>
                        ) : sheet.fuelLiters !== null && !driver.defaultVehicleId ? (
                          <> {" · "}<span className="text-a-warning">véhicule à choisir</span></>
                        ) : null}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {driver.employeeId ? (
                      <AButton
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => openDriver(driver.employeeId as string)}
                      >
                        Ouvrir la fiche
                      </AButton>
                    ) : (
                      <span className="text-[11px] text-a-fg-muted">
                        Rattacher un salarié à la tournée
                      </span>
                    )}
                    {sheet && !validated ? (
                      <AButton
                        type="button"
                        size="sm"
                        disabled={busyId === sheet.id}
                        onClick={() => void validate(driver)}
                      >
                        {busyId === sheet.id ? "Validation…" : "Valider"}
                      </AButton>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      <ADrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Ouvrir une fiche livreur"
        description="La saisie des caisses, du kilométrage et du carburant se fait sur la fiche du livreur."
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
            <AButton type="button" size="sm" variant="ghost" onClick={() => setDrawerOpen(false)}>
              Fermer
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={!pickEmployeeId}
              onClick={() => {
                setDrawerOpen(false);
                openDriver(pickEmployeeId);
              }}
            >
              Ouvrir
            </AButton>
          </div>
        </div>
      </ADrawer>
    </div>
  );
}

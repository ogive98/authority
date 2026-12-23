"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ABadge,
  AButton,
  ADrawer,
  AEmptyState,
  AErrorState,
  AFilterBar,
  AForbiddenState,
  AInput,
  AKpiCard,
  APageSection,
  ASkeleton,
} from "@/components/a";
import { fetchEmployees, type HrEmployee } from "@/lib/hr";
import {
  ADVANCE_METHOD_LABELS,
  advanceMethodLabel,
  advanceStatusLabel,
  advanceStatusTone,
  approveAdvance,
  cancelAdvance,
  createAdvance,
  disburseAdvance,
  fetchAdvances,
  nextPeriods,
  rejectAdvance,
  type HrAdvance,
} from "@/lib/hr-advances";
import {
  softGhostBtn,
  softPanel,
  softSelect,
  softTableWrap,
  softThead,
  softTr,
} from "@/lib/d294-ui";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlNumber } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: HrAdvance[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type DrawerMode = null | "create" | "disburse" | "detail" | "reject";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function money(value: string | null, locale: string): string {
  if (!value) return "—";
  return `${formatIntlNumber(Number(value), locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })} TND`;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
        .join(";"),
    )
    .join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const METHODS = Object.keys(ADVANCE_METHOD_LABELS);

/** Avances salariales — demande, échéancier, décaissement et retenue auto. */
export function HrAdvancesPanel() {
  const locale = useIntlLocale();
  const searchParams = useSearchParams();
  const prefillDone = useRef(false);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [q, setQ] = useState("");
  const [drawer, setDrawer] = useState<DrawerMode>(null);
  const [selected, setSelected] = useState<HrAdvance | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [employeeId, setEmployeeId] = useState("");
  const [amount, setAmount] = useState("");
  const [installmentsCount, setInstallmentsCount] = useState("3");
  const [firstDueYm, setFirstDueYm] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");

  const [method, setMethod] = useState("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [bank, setBank] = useState("");
  const [paidAt, setPaidAt] = useState(today());
  const [decisionNote, setDecisionNote] = useState("");

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const [res, emp] = await Promise.all([
      fetchAdvances({ status: statusFilter || undefined, q, limit: 200 }),
      fetchEmployees(undefined, "ACTIVE"),
    ]);
    if (emp.ok) setEmployees(emp.data.items);
    if (!res.ok) {
      setState(
        res.status === 403
          ? { kind: "forbidden", message: res.message }
          : { kind: "error", message: res.message },
      );
      return;
    }
    setState({ kind: "ok", items: res.data.items });
  }, [q, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  // Authority X opens the advance form pre-filled; the user still reviews and submits.
  useEffect(() => {
    if (prefillDone.current) return;
    if (searchParams.get("create") !== "1") return;
    if (searchParams.get("source") !== "authority_x") return;
    if (employees.length === 0) return;
    prefillDone.current = true;
    const employee = searchParams.get("employeeId") ?? "";
    const rawAmount = searchParams.get("amount") ?? "";
    setFormError(null);
    setEmployeeId(
      employee && employees.some((e) => e.id === employee)
        ? employee
        : (employees[0]?.id ?? ""),
    );
    setAmount(rawAmount && Number(rawAmount) > 0 ? rawAmount : "");
    setInstallmentsCount("3");
    setFirstDueYm(nextPeriods(1)[0] ?? "");
    setReason("");
    setNotes("");
    setDrawer("create");
  }, [searchParams, employees]);

  const advances = useMemo(
    () => (state.kind === "ok" ? state.items : []),
    [state],
  );
  const pending = useMemo(
    () => advances.filter((row) => row.status === "REQUESTED"),
    [advances],
  );
  const toDisburse = useMemo(
    () => advances.filter((row) => row.status === "APPROVED"),
    [advances],
  );
  const outstanding = useMemo(
    () =>
      advances
        .filter((row) => row.status === "DISBURSED")
        .reduce((sum, row) => sum + Number(row.remaining), 0),
    [advances],
  );
  const disbursedTotal = useMemo(
    () =>
      advances
        .filter((row) => row.status === "DISBURSED" || row.status === "CLOSED")
        .reduce((sum, row) => sum + Number(row.amount), 0),
    [advances],
  );

  const schedulePreview = useMemo(() => {
    const total = Number(amount);
    const count = Number(installmentsCount);
    if (!Number.isFinite(total) || total <= 0) return [];
    if (!Number.isInteger(count) || count < 1) return [];
    const periods = nextPeriods(count, firstDueYm ? new Date(`${firstDueYm}-01T00:00:00Z`) : new Date());
    const base = Math.floor((total / count) * 1000) / 1000;
    return periods.map((dueYm, index) => ({
      seq: index + 1,
      dueYm,
      amount:
        index === count - 1
          ? Math.round((total - base * (count - 1)) * 1000) / 1000
          : base,
    }));
  }, [amount, installmentsCount, firstDueYm]);

  function openCreate() {
    setFormError(null);
    setEmployeeId(employees[0]?.id ?? "");
    setAmount("");
    setInstallmentsCount("3");
    setFirstDueYm(nextPeriods(1)[0] ?? "");
    setReason("");
    setNotes("");
    setDrawer("create");
  }

  function openDisburse(row: HrAdvance) {
    setFormError(null);
    setSelected(row);
    setMethod("BANK_TRANSFER");
    setReference("");
    setBank("");
    setPaidAt(today());
    setDrawer("disburse");
  }

  function openReject(row: HrAdvance) {
    setFormError(null);
    setSelected(row);
    setDecisionNote("");
    setDrawer("reject");
  }

  function openDetail(row: HrAdvance) {
    setFormError(null);
    setSelected(row);
    setDrawer("detail");
  }

  async function onCreate() {
    const total = Number(amount);
    const count = Number(installmentsCount);
    if (!employeeId) {
      setFormError("Employé requis.");
      return;
    }
    if (!Number.isFinite(total) || total <= 0) {
      setFormError("Montant positif requis.");
      return;
    }
    if (!Number.isInteger(count) || count < 1 || count > 36) {
      setFormError("Nombre d’échéances entre 1 et 36.");
      return;
    }
    if (firstDueYm && !/^\d{4}-(0[1-9]|1[0-2])$/.test(firstDueYm)) {
      setFormError("Période de début invalide (AAAA-MM).");
      return;
    }
    setBusy(true);
    setFormError(null);
    const res = await createAdvance({
      employeeId,
      amount: total,
      installmentsCount: count,
      firstDueYm: firstDueYm || undefined,
      reason: reason.trim() || undefined,
      notes: notes.trim() || undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawer(null);
    await load();
  }

  async function onApprove(row: HrAdvance) {
    setBusy(true);
    setActionError(null);
    const res = await approveAdvance(row.id);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    await load();
  }

  async function onReject() {
    if (!selected) return;
    setBusy(true);
    setFormError(null);
    const res = await rejectAdvance(selected.id, decisionNote.trim() || undefined);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawer(null);
    await load();
  }

  async function onCancel(row: HrAdvance) {
    setBusy(true);
    setActionError(null);
    const res = await cancelAdvance(row.id);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    await load();
  }

  async function onDisburse() {
    if (!selected) return;
    setBusy(true);
    setFormError(null);
    const res = await disburseAdvance(selected.id, {
      method,
      reference: reference.trim() || undefined,
      bank: bank.trim() || undefined,
      paidAt: paidAt || undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawer(null);
    await load();
  }

  function exportCsv() {
    downloadCsv("avances-salaire.csv", [
      [
        "N°",
        "Matricule",
        "Employé",
        "Montant",
        "Échéances",
        "Reste",
        "Déduit",
        "Statut",
        "Décaissée le",
        "Mode",
      ],
      ...advances.map((row) => [
        row.number,
        row.employeeMatricule,
        row.employeeName,
        row.amount,
        String(row.installmentsCount),
        row.remaining,
        row.deducted,
        advanceStatusLabel(row.status),
        row.disbursedAt?.slice(0, 10) ?? "",
        advanceMethodLabel(row.disbursementMethod),
      ]),
    ]);
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Demandes en attente"
          value={String(pending.length)}
          delta={pending.length > 0 ? "à décider" : undefined}
          deltaTone={pending.length > 0 ? "warning" : "neutral"}
        />
        <AKpiCard
          label="À décaisser"
          value={String(toDisburse.length)}
          delta={toDisburse.length > 0 ? "approuvées" : undefined}
          deltaTone={toDisburse.length > 0 ? "warning" : "neutral"}
        />
        <AKpiCard
          label="Reste à retenir"
          value={money(String(outstanding), locale)}
          delta="échéances à venir"
        />
        <AKpiCard label="Total décaissé" value={money(String(disbursedTotal), locale)} />
      </div>

      {actionError ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
          {actionError}
        </p>
      ) : null}

      <AFilterBar
        filters={
          <>
            <AInput
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="N°, matricule, salarié…"
              aria-label="Rechercher une avance"
            />
            <select
              className={softSelect}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrer les avances"
            >
              <option value="">Tous les statuts</option>
              <option value="REQUESTED">Demandée</option>
              <option value="APPROVED">Approuvée</option>
              <option value="DISBURSED">Décaissée</option>
              <option value="CLOSED">Soldée</option>
              <option value="REJECTED">Refusée</option>
              <option value="CANCELLED">Annulée</option>
            </select>
          </>
        }
        utilities={
          <AButton type="button" size="sm" onClick={openCreate}>
            Nouvelle avance
          </AButton>
        }
      />

      <APageSection
        title="Avances & échéanciers"
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="text-[length:var(--a-text-sm)] font-medium text-a-fg-muted hover:text-a-fg"
              onClick={() => window.print()}
            >
              Imprimer
            </button>
            <button
              type="button"
              className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline"
              onClick={exportCsv}
              disabled={advances.length === 0}
            >
              Exporter CSV
            </button>
          </div>
        }
        bare
      >
        {state.kind === "loading" ? (
          <ASkeleton className="h-40 w-full" />
        ) : null}
        {state.kind === "forbidden" ? (
          <AForbiddenState message={state.message} />
        ) : null}
        {state.kind === "error" ? (
          <AErrorState
            message={state.message}
            retryable
            onRetry={() => void load()}
          />
        ) : null}
        {state.kind === "ok" && advances.length === 0 ? (
          <AEmptyState
            title="Aucune avance"
            description="Une avance suit un échéancier : décaissement 425/512 puis retenue automatique sur bulletin (421/425)."
            actionLabel="Nouvelle avance"
            onAction={openCreate}
          />
        ) : null}
        {state.kind === "ok" && advances.length > 0 ? (
          <div className={softTableWrap}>
            <table className="w-full min-w-[1080px] text-left text-[length:var(--a-text-sm)]">
              <thead className={softThead}>
                <tr>
                  <th className="a-table-cell font-medium">N°</th>
                  <th className="a-table-cell font-medium">Salarié</th>
                  <th className="a-table-cell font-medium">Montant</th>
                  <th className="a-table-cell font-medium">Échéances</th>
                  <th className="a-table-cell font-medium">Reste</th>
                  <th className="a-table-cell font-medium">Statut</th>
                  <th className="a-table-cell font-medium">Décaissée le</th>
                  <th className="a-table-cell font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {advances.map((row) => (
                  <tr key={row.id} className={softTr}>
                    <td className="a-mono a-table-cell">{row.number}</td>
                    <td className="a-table-cell">
                      {row.employeeMatricule} · {row.employeeName}
                    </td>
                    <td className="a-mono a-tabular a-table-cell">
                      {money(row.amount, locale)}
                    </td>
                    <td className="a-table-cell text-a-fg-muted">
                      {row.installmentsCount}× · dès{" "}
                      <span className="a-mono">{row.firstDueYm}</span>
                    </td>
                    <td className="a-mono a-tabular a-table-cell">
                      {money(row.remaining, locale)}
                    </td>
                    <td className="a-table-cell">
                      <ABadge tone={advanceStatusTone(row.status)}>
                        {advanceStatusLabel(row.status)}
                      </ABadge>
                    </td>
                    <td className="a-mono a-tabular a-table-cell text-a-fg-muted">
                      {row.disbursedAt ? row.disbursedAt.slice(0, 10) : "—"}
                    </td>
                    <td className="a-table-cell">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="text-[length:var(--a-text-sm)] font-medium text-a-fg-muted hover:text-a-fg"
                          onClick={() => openDetail(row)}
                        >
                          Détails
                        </button>
                        {row.status === "REQUESTED" ? (
                          <>
                            <button
                              type="button"
                              className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline disabled:opacity-50"
                              disabled={busy}
                              onClick={() => void onApprove(row)}
                            >
                              Approuver
                            </button>
                            <button
                              type="button"
                              className="text-[length:var(--a-text-sm)] font-medium text-a-danger-fg hover:underline"
                              onClick={() => openReject(row)}
                            >
                              Refuser
                            </button>
                          </>
                        ) : null}
                        {row.status === "APPROVED" ? (
                          <button
                            type="button"
                            className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline"
                            onClick={() => openDisburse(row)}
                          >
                            Décaisser
                          </button>
                        ) : null}
                        {row.status === "REQUESTED" ||
                        row.status === "APPROVED" ? (
                          <button
                            type="button"
                            className="text-[length:var(--a-text-sm)] font-medium text-a-fg-subtle hover:text-a-fg disabled:opacity-50"
                            disabled={busy}
                            onClick={() => void onCancel(row)}
                          >
                            Annuler
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </APageSection>

      <ADrawer
        open={drawer === "create"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title="Nouvelle avance"
        description="L’échéancier est généré à l’approbation. Le décaissement sort en 425, la retenue paie solde 425 par 421."
      >
        <div className={`${softPanel} space-y-3`}>
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Employé
            </span>
            <select
              className={softSelect}
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              <option value="">—</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.matricule} · {e.displayName}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Montant TND
              </span>
              <AInput
                type="number"
                min={1}
                step="0.001"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Nombre d’échéances
              </span>
              <AInput
                type="number"
                min={1}
                max={36}
                step="1"
                value={installmentsCount}
                onChange={(e) => setInstallmentsCount(e.target.value)}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Première retenue (AAAA-MM)
              </span>
              <AInput
                value={firstDueYm}
                onChange={(e) => setFirstDueYm(e.target.value)}
                placeholder="2026-12"
                className="a-mono"
              />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Motif
            </span>
            <AInput
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optionnel"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Note interne
            </span>
            <AInput
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optionnel"
            />
          </label>

          {schedulePreview.length > 0 ? (
            <div className="rounded-[var(--a-radius-sm)] bg-a-surface-2/50 px-3 py-2">
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Aperçu de l’échéancier
              </p>
              <ul className="mt-1 space-y-1">
                {schedulePreview.map((row) => (
                  <li
                    key={row.seq}
                    className="flex justify-between gap-3 a-mono text-[length:var(--a-text-xs)]"
                  >
                    <span className="text-a-fg-muted">
                      {row.seq}. {row.dueYm}
                    </span>
                    <span className="a-tabular text-a-fg">
                      {money(String(row.amount), locale)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <AButton type="button" disabled={busy} onClick={() => void onCreate()}>
            {busy ? "Enregistrement…" : "Créer l’avance"}
          </AButton>
        </div>
      </ADrawer>

      <ADrawer
        open={drawer === "disburse"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title="Décaisser l’avance"
        description={
          selected
            ? `${selected.number} · ${selected.employeeName} · ${money(selected.amount, locale)}`
            : undefined
        }
      >
        <div className={`${softPanel} space-y-3`}>
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Mode
            </span>
            <select
              className={softSelect}
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              {METHODS.map((value) => (
                <option key={value} value={value}>
                  {ADVANCE_METHOD_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Date de paiement
              </span>
              <AInput
                type="date"
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Banque
              </span>
              <AInput
                value={bank}
                onChange={(e) => setBank(e.target.value)}
                placeholder="Optionnel"
              />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Référence
            </span>
            <AInput
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Virement / chèque n°…"
            />
          </label>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            Génère le décaissement caisse/banque confirmé (Dr 425 / Cr 512 ou
            53). Idempotent : un nouvel appel réutilise le brouillon.
          </p>
          <AButton
            type="button"
            disabled={busy}
            onClick={() => void onDisburse()}
          >
            {busy ? "Décaissement…" : "Confirmer le décaissement"}
          </AButton>
        </div>
      </ADrawer>

      <ADrawer
        open={drawer === "reject"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title="Refuser la demande"
        description={
          selected
            ? `${selected.number} · ${selected.employeeName} · ${money(selected.amount, locale)}`
            : undefined
        }
      >
        <div className={`${softPanel} space-y-3`}>
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Motif du refus
            </span>
            <AInput
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              placeholder="Optionnel"
            />
          </label>
          <AButton
            type="button"
            variant="danger"
            disabled={busy}
            onClick={() => void onReject()}
          >
            {busy ? "Enregistrement…" : "Refuser"}
          </AButton>
        </div>
      </ADrawer>

      <ADrawer
        open={drawer === "detail"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title={selected ? `Avance ${selected.number}` : "Avance"}
        description={
          selected
            ? `${selected.employeeMatricule} · ${selected.employeeName}`
            : undefined
        }
      >
        {selected ? (
          <div className={`${softPanel} space-y-4`}>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Montant
                </dt>
                <dd className="a-mono a-tabular font-medium">
                  {money(selected.amount, locale)} {selected.currency}
                </dd>
              </div>
              <div>
                <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Statut
                </dt>
                <dd>
                  <ABadge tone={advanceStatusTone(selected.status)}>
                    {advanceStatusLabel(selected.status)}
                  </ABadge>
                </dd>
              </div>
              <div>
                <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Reste à retenir
                </dt>
                <dd className="a-mono a-tabular">{money(selected.remaining, locale)}</dd>
              </div>
              <div>
                <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Déjà retenu
                </dt>
                <dd className="a-mono a-tabular">{money(selected.deducted, locale)}</dd>
              </div>
              <div>
                <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Décaissement
                </dt>
                <dd className="text-[length:var(--a-text-sm)]">
                  {selected.disbursedAt
                    ? `${selected.disbursedAt.slice(0, 10)} · ${advanceMethodLabel(selected.disbursementMethod)}`
                    : "Non décaissée"}
                </dd>
              </div>
              <div>
                <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Écriture de décaissement
                </dt>
                <dd className="a-mono text-[length:var(--a-text-xs)]">
                  {selected.disbursementGlEntryId
                    ? selected.disbursementGlEntryId
                    : "—"}
                </dd>
              </div>
              {selected.reason ? (
                <div className="sm:col-span-2">
                  <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                    Motif
                  </dt>
                  <dd className="text-[length:var(--a-text-sm)]">
                    {selected.reason}
                  </dd>
                </div>
              ) : null}
            </dl>

            <div>
              <p className="mb-2 text-[length:var(--a-text-sm)] font-medium">
                Échéancier
              </p>
              {selected.installments.length === 0 ? (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  L’échéancier sera généré à l’approbation.
                </p>
              ) : (
                <div className={softTableWrap}>
                  <table className="w-full text-left text-[length:var(--a-text-sm)]">
                    <thead className={softThead}>
                      <tr>
                        <th className="a-table-cell font-medium">#</th>
                        <th className="a-table-cell font-medium">Période</th>
                        <th className="a-table-cell font-medium">Montant</th>
                        <th className="a-table-cell font-medium">Statut</th>
                        <th className="a-table-cell font-medium">Retenu le</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.installments.map((row) => (
                        <tr key={row.id} className={softTr}>
                          <td className="a-mono a-table-cell">{row.seq}</td>
                          <td className="a-mono a-table-cell">{row.dueYm}</td>
                          <td className="a-mono a-tabular a-table-cell">
                            {money(row.amount, locale)}
                          </td>
                          <td className="a-table-cell">
                            <ABadge
                              tone={
                                row.status === "DEDUCTED"
                                  ? "success"
                                  : row.status === "CANCELLED"
                                    ? "danger"
                                    : "neutral"
                              }
                            >
                              {row.status === "DEDUCTED"
                                ? "Retenue"
                                : row.status === "CANCELLED"
                                  ? "Annulée"
                                  : "En attente"}
                            </ABadge>
                          </td>
                          <td className="a-mono a-tabular a-table-cell text-a-fg-muted">
                            {row.deductedAt ? row.deductedAt.slice(0, 10) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={softGhostBtn}
                onClick={() => window.print()}
              >
                Imprimer
              </button>
            </div>
          </div>
        ) : null}
      </ADrawer>
    </>
  );
}

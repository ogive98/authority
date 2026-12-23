"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AInput,
  AKpiCard,
  APageBody,
  APageSection,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal } from "@/lib/i18n/format";
import {
  cancelPortalAdvance,
  fetchPortalAdvances,
  portalAdvanceStatusLabel,
  portalAdvanceStatusTone,
  requestPortalAdvance,
  type PortalAdvance,
} from "@/lib/employee-portal";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: PortalAdvance[] }
  | { kind: "error"; message: string };

function currentYm(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

function nextPeriods(count: number, fromYm: string): string[] {
  const [year, month] = fromYm.split("-").map(Number);
  const base = year * 12 + (month - 1);
  return Array.from({ length: count }, (_, index) => {
    const total = base + index;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
  });
}

function money(value: string | number, locale: string): string {
  return `${formatIntlDecimal(value, locale, 3)} TND`;
}

export default function EmployeePortalAvancesPage() {
  const intl = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const [amount, setAmount] = useState("");
  const [installmentsCount, setInstallmentsCount] = useState("3");
  const [firstDueYm, setFirstDueYm] = useState(currentYm());
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const res = await fetchPortalAdvances();
    if (!res.data) {
      setState({
        kind: "error",
        message:
          res.status === 403
            ? "Module RH indisponible pour votre société."
            : "Impossible de charger vos avances.",
      });
      return;
    }
    setState({ kind: "ok", items: res.data.items });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const items = state.kind === "ok" ? state.items : [];
  const pending = items.filter((row) => row.status === "REQUESTED");
  const running = items.filter((row) => row.status === "DISBURSED");
  const outstanding = running.reduce(
    (sum, row) => sum + Number(row.remaining),
    0,
  );
  const totalReceived = items
    .filter((row) => row.status === "DISBURSED" || row.status === "CLOSED")
    .reduce((sum, row) => sum + Number(row.amount), 0);

  const preview = useMemo(() => {
    const total = Number(amount);
    const count = Number(installmentsCount);
    if (!Number.isFinite(total) || total <= 0) return [];
    if (!Number.isInteger(count) || count < 1 || count > 36) return [];
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(firstDueYm)) return [];
    const periods = nextPeriods(count, firstDueYm);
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

  async function onRequest() {
    const total = Number(amount);
    const count = Number(installmentsCount);
    if (!Number.isFinite(total) || total <= 0) {
      setFormError("Montant positif requis.");
      return;
    }
    if (!Number.isInteger(count) || count < 1 || count > 36) {
      setFormError("Nombre d’échéances entre 1 et 36.");
      return;
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(firstDueYm)) {
      setFormError("Première retenue au format AAAA-MM.");
      return;
    }
    setBusy(true);
    setFormError(null);
    const res = await requestPortalAdvance({
      amount: total,
      installmentsCount: count,
      firstDueYm,
      reason: reason.trim() || undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setAmount("");
    setReason("");
    await load();
  }

  async function onCancel(id: string) {
    setCancellingId(id);
    setActionError(null);
    const res = await cancelPortalAdvance(id);
    if (!res.ok) setActionError(res.message);
    setCancellingId(null);
    await load();
  }

  return (
    <>
      <AScreenHeader
        kicker="Portail employé"
        title="Mes avances"
        description="Demande avec échéancier — retenue automatique sur chaque bulletin après accord RH."
      />
      <APageBody>
        {actionError ? (
          <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {actionError}
          </p>
        ) : null}

        {state.kind === "ok" ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <AKpiCard
              label="Demandes en attente"
              value={String(pending.length)}
              delta={pending.length > 0 ? "en cours d’examen" : undefined}
              deltaTone={pending.length > 0 ? "warning" : "neutral"}
            />
            <AKpiCard
              label="Reste à rembourser"
              value={money(outstanding, intl)}
              delta={running.length > 0 ? `${running.length} avance(s)` : undefined}
            />
            <AKpiCard label="Total reçu" value={money(totalReceived, intl)} />
          </div>
        ) : null}

        <APageSection
          title="Nouvelle demande"
          action={
            <AButton
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void onRequest()}
            >
              Envoyer la demande
            </AButton>
          }
        >
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                placeholder="500"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Échéances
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
                Première retenue
              </span>
              <AInput
                value={firstDueYm}
                onChange={(e) => setFirstDueYm(e.target.value)}
                placeholder="2026-12"
                className="a-mono"
              />
            </label>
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
          </div>

          {preview.length > 0 ? (
            <div className="rounded-[var(--a-radius-sm)] bg-a-surface-2/50 px-3 py-2">
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Aperçu de l’échéancier
              </p>
              <ul className="mt-1 space-y-1">
                {preview.map((row) => (
                  <li
                    key={row.seq}
                    className="flex justify-between gap-3 a-mono text-[length:var(--a-text-xs)]"
                  >
                    <span className="text-a-fg-muted">
                      {row.seq}. {row.dueYm}
                    </span>
                    <span className="a-tabular">{money(row.amount, intl)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            La retenue démarre sur le bulletin de la période indiquée et
            s’arrête dès que l’avance est soldée.
          </p>
        </APageSection>

        {state.kind === "loading" ? <ASkeleton className="h-40 w-full" /> : null}
        {state.kind === "error" ? (
          <AErrorState
            message={state.message}
            retryable
            onRetry={() => void load()}
          />
        ) : null}
        {state.kind === "ok" && items.length === 0 ? (
          <AEmptyState
            title="Aucune avance"
            description="Vos demandes et leurs échéanciers apparaîtront ici."
          />
        ) : null}
        {state.kind === "ok" && items.length > 0 ? (
          <APageSection title="Suivi" bare>
            <ASoftTable className="min-w-[820px]">
              <ASoftThead>
                <tr>
                  <th className="a-table-cell font-medium">N°</th>
                  <th className="a-table-cell font-medium">Montant</th>
                  <th className="a-table-cell font-medium">Échéancier</th>
                  <th className="a-table-cell font-medium">Reste</th>
                  <th className="a-table-cell font-medium">Statut</th>
                  <th className="a-table-cell font-medium">Versée le</th>
                  <th className="a-table-cell font-medium">Actions</th>
                </tr>
              </ASoftThead>
              <tbody>
                {items.map((row) => (
                  <Fragment key={row.id}>
                    <ASoftTr>
                      <td className="a-mono a-table-cell">{row.number}</td>
                      <td className="a-mono a-tabular a-table-cell">
                        {money(row.amount, intl)}
                      </td>
                      <td className="a-table-cell text-a-fg-muted">
                        {row.installmentsCount}× · dès{" "}
                        <span className="a-mono">{row.firstDueYm}</span>
                      </td>
                      <td className="a-mono a-tabular a-table-cell">
                        {money(row.remaining, intl)}
                      </td>
                      <td className="a-table-cell">
                        <ABadge tone={portalAdvanceStatusTone(row.status)}>
                          {portalAdvanceStatusLabel(row.status)}
                        </ABadge>
                      </td>
                      <td className="a-mono a-tabular a-table-cell text-a-fg-muted">
                        {row.disbursedAt ? row.disbursedAt.slice(0, 10) : "—"}
                      </td>
                      <td className="a-table-cell">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline"
                            onClick={() =>
                              setOpenId((prev) => (prev === row.id ? null : row.id))
                            }
                          >
                            {openId === row.id ? "Masquer" : "Échéancier"}
                          </button>
                          {row.status === "REQUESTED" ? (
                            <AButton
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={cancellingId === row.id}
                              onClick={() => void onCancel(row.id)}
                            >
                              Annuler
                            </AButton>
                          ) : null}
                        </div>
                      </td>
                    </ASoftTr>
                    {openId === row.id ? (
                      <ASoftTr>
                        <td className="a-table-cell" colSpan={7}>
                          {row.installments.length === 0 ? (
                            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                              L’échéancier sera généré après approbation RH.
                            </p>
                          ) : (
                            <div className="space-y-1">
                              {row.reason ? (
                                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                                  Motif : {row.reason}
                                </p>
                              ) : null}
                              <ul className="grid gap-1 sm:grid-cols-2">
                                {row.installments.map((inst) => (
                                  <li
                                    key={inst.id}
                                    className="flex items-center justify-between gap-3 rounded-[var(--a-radius-sm)] bg-a-surface-2/50 px-2 py-1 text-[length:var(--a-text-xs)]"
                                  >
                                    <span className="a-mono text-a-fg-muted">
                                      {inst.seq}. {inst.dueYm}
                                    </span>
                                    <span className="a-mono a-tabular">
                                      {money(inst.amount, intl)}
                                    </span>
                                    <ABadge
                                      tone={
                                        inst.status === "DEDUCTED"
                                          ? "success"
                                          : inst.status === "CANCELLED"
                                            ? "danger"
                                            : "neutral"
                                      }
                                    >
                                      {inst.status === "DEDUCTED"
                                        ? "Retenue"
                                        : inst.status === "CANCELLED"
                                          ? "Annulée"
                                          : "À venir"}
                                    </ABadge>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </td>
                      </ASoftTr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </ASoftTable>
          </APageSection>
        ) : null}
      </APageBody>
    </>
  );
}

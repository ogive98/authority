"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AInput,
  AKpiCard,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import { softPanel } from "@/lib/d294-ui";
import {
  fetchPayrollCampaignPreview,
  fetchPayrollPostingStatus,
  postPayrollPeriod,
  runPayrollCampaign,
  type PayrollCampaignItem,
  type PayrollCampaignPreview,
  type PayrollCampaignRun,
  type PayrollCampaignStatus,
  type PayrollPostPeriodResult,
} from "@/lib/hr";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlNumber } from "@/lib/i18n/format";

type LoadState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; preview: PayrollCampaignPreview }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

const STATUS_LABEL: Record<PayrollCampaignStatus, string> = {
  READY: "Prêt",
  EXISTS: "Déjà généré",
  PENDING: "Pièces manquantes",
};

const STATUS_TONE: Record<
  PayrollCampaignStatus,
  "success" | "neutral" | "warning"
> = {
  READY: "success",
  EXISTS: "neutral",
  PENDING: "warning",
};

const PENDING_LABELS: Record<string, string> = {
  "cnss.snapshot": "CNSS",
  "irpp.snapshot": "IRPP",
};

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function currentPeriodYm(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function money(value: number | null, locale: string): string {
  if (value == null) return "—";
  return `${formatIntlNumber(value, locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })} TND`;
}

function pendingLabel(code: string): string {
  return PENDING_LABELS[code] ?? code;
}

export function HrPayrollCampaignPanel({
  onGenerated,
}: {
  onGenerated?: () => void;
}) {
  const locale = useIntlLocale();
  const [periodYm, setPeriodYm] = useState(currentPeriodYm);
  const [state, setState] = useState<LoadState>({ kind: "idle" });
  const [runResult, setRunResult] = useState<PayrollCampaignRun | null>(null);
  const [postResult, setPostResult] = useState<PayrollPostPeriodResult | null>(
    null,
  );
  const [posting, setPosting] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const [postingBusy, setPostingBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const periodValid = PERIOD_RE.test(periodYm);

  const load = useCallback(async (period: string) => {
    if (!PERIOD_RE.test(period)) {
      setState({ kind: "idle" });
      return;
    }
    setState({ kind: "loading" });
    setActionError(null);
    const [res, statusRes] = await Promise.all([
      fetchPayrollCampaignPreview({ periodYm: period }),
      fetchPayrollPostingStatus(period),
    ]);
    setPosting(
      new Map(
        statusRes.ok ? statusRes.data.items.map((i) => [i.bulletinId, i.entryNumber]) : [],
      ),
    );
    if (res.ok) {
      setState({ kind: "ok", preview: res.data });
    } else if (res.status === 403) {
      setState({ kind: "forbidden", message: res.message });
    } else {
      setState({ kind: "error", message: res.message });
    }
  }, []);

  useEffect(() => {
    void load(periodYm);
  }, [periodYm, load]);

  const summary = state.kind === "ok" ? state.preview.summary : null;

  const sorted = useMemo(() => {
    if (state.kind !== "ok") return [];
    const rank: Record<PayrollCampaignStatus, number> = {
      READY: 0,
      PENDING: 1,
      EXISTS: 2,
    };
    return [...state.preview.items].sort(
      (a, b) =>
        rank[a.status] - rank[b.status] ||
        a.employeeName.localeCompare(b.employeeName, "fr"),
    );
  }, [state]);

  async function onRun() {
    setBusy(true);
    setActionError(null);
    const res = await runPayrollCampaign({ periodYm });
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setRunResult(res.data);
    await load(periodYm);
    if (res.data.created.length > 0) onGenerated?.();
  }

  async function onPostPeriod() {
    setPostingBusy(true);
    setActionError(null);
    setPostResult(null);
    const res = await postPayrollPeriod(periodYm);
    setPostingBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setPostResult(res.data);
    await load(periodYm);
  }

  return (
    <div className="space-y-4">
      <section className={softPanel} aria-labelledby="hr-campaign-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="hr-campaign-title"
              className="text-[length:var(--a-text-md)] font-medium text-a-fg"
            >
              Campagne de paie
            </h2>
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Génère les bulletins de tous les contrats actifs pour la période.
              Un bulletin déjà existant est ignoré, jamais remplacé.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
              Période
              <AInput
                type="month"
                value={periodYm}
                onChange={(e) => {
                  const next = e.target.value;
                  setPeriodYm(PERIOD_RE.test(next) ? next : next.slice(0, 7));
                }}
                className="w-40"
                aria-label="Période de la campagne"
              />
            </label>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={state.kind === "loading" || !periodValid}
              onClick={() => void load(periodYm)}
            >
              Actualiser
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={
                busy ||
                !periodValid ||
                state.kind !== "ok" ||
                (summary?.ready ?? 0) === 0
              }
              onClick={() => void onRun()}
            >
              {busy ? "Génération…" : "Générer les bulletins"}
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="outline"
              disabled={
                postingBusy ||
                !periodValid ||
                state.kind !== "ok" ||
                (summary?.exists ?? 0) === 0 ||
                posting.size >= (summary?.exists ?? 0)
              }
              onClick={() => void onPostPeriod()}
            >
              {postingBusy ? "Comptabilisation…" : "Comptabiliser la période"}
            </AButton>
          </div>
        </div>

        {actionError ? (
          <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {actionError}
          </p>
        ) : null}

        {postResult ? (
          <div className="space-y-3 rounded-[var(--a-radius-md)] border border-[color:var(--a-border-subtle)] p-3">
            <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
              Comptabilisation
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Comptabilisés
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-sm)] text-a-success-fg">
                  {postResult.posted.length}
                </p>
              </div>
              <div>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Déjà comptabilisés
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-sm)]">
                  {postResult.existing.length}
                </p>
              </div>
              <div>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Échecs
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-sm)] text-a-danger-fg">
                  {postResult.failed.length}
                </p>
              </div>
            </div>
            {postResult.failed.length > 0 ? (
              <ul className="space-y-1">
                {postResult.failed.map((f) => (
                  <li
                    key={f.bulletinId}
                    className="text-[length:var(--a-text-sm)] text-a-danger-fg"
                  >
                    {f.bulletinNumber} — {f.code} : {f.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {runResult ? (
          <div className="space-y-3 rounded-[var(--a-radius-md)] border border-[color:var(--a-border-subtle)] p-3">
            <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
              Résultat
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Créés
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-sm)] text-a-success-fg">
                  {runResult.created.length}
                </p>
              </div>
              <div>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Ignorés
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-sm)]">
                  {runResult.skipped.length}
                </p>
              </div>
              <div>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Échecs
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-sm)] text-a-danger-fg">
                  {runResult.failed.length}
                </p>
              </div>
            </div>
            {runResult.failed.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {runResult.failed.map((f) => (
                  <li
                    key={f.contractId}
                    className="text-[length:var(--a-text-sm)] text-a-danger-fg"
                  >
                    {f.employeeName} — {f.code} : {f.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>

      {state.kind === "loading" ? <ASkeleton className="h-40 w-full" /> : null}
      {state.kind === "forbidden" ? (
        <AForbiddenState message={state.message} />
      ) : null}
      {state.kind === "error" ? (
        <AErrorState
          message={state.message}
          retryable
          onRetry={() => void load(periodYm)}
        />
      ) : null}

      {state.kind === "ok" && summary ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <AKpiCard label="Prêts à générer" value={String(summary.ready)} />
            <AKpiCard label="Déjà générés" value={String(summary.exists)} />
            <AKpiCard
              label="Pièces manquantes"
              value={String(summary.pending)}
              deltaTone={summary.pending > 0 ? "warning" : "neutral"}
            />
            <AKpiCard
              label="Net total (prêts)"
              value={money(summary.netTotalReady, locale)}
            />
            <AKpiCard label="Comptabilisés" value={String(posting.size)} />
          </div>

          {sorted.length === 0 ? (
            <AEmptyState
              title="Aucun contrat actif"
              description="Aucun contrat salarié actif sur cette période — créez le contrat depuis la fiche salarié."
            />
          ) : (
            <ASoftTable className="min-w-[46rem]">
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>Employé</ASoftTh>
                  <ASoftTh>Contrat</ASoftTh>
                  <ASoftTh>Base</ASoftTh>
                  <ASoftTh>Net estimé</ASoftTh>
                  <ASoftTh>Statut</ASoftTh>
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {sorted.map((item: PayrollCampaignItem) => (
                  <ASoftTr key={item.contractId}>
                    <ASoftTd>
                      {item.matricule ? `${item.matricule} · ` : ""}
                      {item.employeeName}
                    </ASoftTd>
                    <ASoftTd className="a-mono">{item.contractNumber}</ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {money(item.wageBase, locale)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {money(item.netPay, locale)}
                    </ASoftTd>
                    <ASoftTd>
                      <ABadge tone={STATUS_TONE[item.status]}>
                        {STATUS_LABEL[item.status]}
                      </ABadge>
                      {item.bulletinId && posting.has(item.bulletinId) ? (
                        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
                          <ABadge tone="accent">Comptabilisé</ABadge>{" "}
                          {posting.get(item.bulletinId)}
                        </p>
                      ) : null}
                      {item.status === "PENDING" && item.pending.length > 0 ? (
                        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
                          Manque : {item.pending.map(pendingLabel).join(", ")}
                        </p>
                      ) : null}
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )}
        </>
      ) : null}
    </div>
  );
}

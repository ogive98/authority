"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Banknote,
  Gauge,
  Layers,
  RefreshCw,
  ScrollText,
  Users,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AErrorState,
  AScreenHeader,
  ASkeleton,
  ATabs,
} from "@/components/a";
import {
  CcSection,
  CcSparkline,
  CcStat,
  type CcTone,
} from "@/components/super-admin/cc-widgets";
import { formatMoney } from "@/lib/super-admin-keys";
import {
  fetchSaMetrics,
  peakCount,
  sumCounts,
  type SaMetricsOverview,
} from "@/lib/super-admin-metrics";

const RANGES = [
  { id: "7", label: "7 jours" },
  { id: "14", label: "14 jours" },
  { id: "30", label: "30 jours" },
] as const;

const JOB_STATUS_LABEL: Record<string, string> = {
  PENDING: "En attente",
  RUNNING: "En cours",
  COMPLETED: "Terminés",
  FAILED: "Échecs",
  CANCELLED: "Annulés",
  PAUSED_BY_MODULE: "Pause module",
};

const JOB_STATUS_TONE: Record<string, CcTone> = {
  PENDING: "neutral",
  RUNNING: "accent",
  COMPLETED: "success",
  FAILED: "danger",
  CANCELLED: "neutral",
  PAUSED_BY_MODULE: "warning",
};

const KEY_STATUS_LABEL: Record<string, string> = {
  ISSUED: "Émises",
  SOLD: "Vendues",
  REVOKED: "Révoquées",
};

export default function SuperAdminMetricsPage() {
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("14");
  const [data, setData] = useState<SaMetricsOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoadError(null);
    const res = await fetchSaMetrics(Number(range));
    if (!res.ok) {
      setLoadError(res.message);
      return;
    }
    setData(res.data);
  }, [range]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Métriques" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState message={loadError} retryable onRetry={() => void reload()} />
        </div>
      </>
    );
  }

  if (!data) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Métriques" />
        <div className="grid gap-4 p-[var(--a-space-6)] sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <ASkeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      </>
    );
  }

  const m = data;
  const auditTotal = m.audit.total;
  const sessionsOpened = sumCounts(m.sessions.createdByDay);
  const jobsCreated = sumCounts(m.jobs.createdByDay);
  const jobsFailed = sumCounts(m.jobs.failedByDay);
  const failedPeak = peakCount(m.jobs.failedByDay);
  const maxAction = Math.max(1, ...m.audit.topActions.map((a) => a.count));
  const maxRevenue = Math.max(
    1,
    ...m.keys.revenueByMonth.map((r) => r.revenueCents),
  );

  return (
    <>
      <AScreenHeader
        kicker="Control Center · Métriques"
        title="Métriques"
        description="Agrégats sur données existantes : audit, sessions, jobs, ventes de clés, instance. Aucune série temporelle dédiée n’est stockée."
        status={<ABadge tone="neutral">{m.asOf.slice(11, 16)} UTC</ABadge>}
        primary={
          <div className="flex items-center gap-2">
            <ATabs
              items={RANGES}
              value={range}
              onValueChange={(id) => setRange(id as typeof range)}
              ariaLabel="Période des métriques"
            />
            <AButton variant="secondary" size="sm" onClick={() => void reload()}>
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Rafraîchir
            </AButton>
          </div>
        }
      />

      <div className="space-y-[var(--a-space-6)] p-[var(--a-space-6)]">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <CcStat
            label="Événements audit"
            value={String(auditTotal)}
            hint={`${m.days} derniers jours`}
            tone="accent"
            icon={ScrollText}
          />
          <CcStat
            label="Sessions ouvertes"
            value={String(sessionsOpened)}
            hint={`${m.sessions.activeByRealm.SUPER_ADMIN ?? 0} SA · ${m.sessions.activeByRealm.BUSINESS ?? 0} personnel actifs`}
            tone="success"
            icon={Users}
          />
          <CcStat
            label="Jobs créés"
            value={String(jobsCreated)}
            hint={`${m.jobs.byStatus.COMPLETED ?? 0} terminés sur la période`}
            tone="neutral"
            icon={Activity}
          />
          <CcStat
            label="Échecs jobs"
            value={String(jobsFailed)}
            hint={failedPeak ? `pic ${failedPeak.count} le ${failedPeak.day}` : "aucun échec"}
            tone={jobsFailed > 0 ? "danger" : "success"}
            icon={AlertTriangle}
          />
          <CcStat
            label="DLQ"
            value={String(m.jobs.dlqTotal)}
            hint={`${sumCounts(m.jobs.dlqByDay)} entrée(s) sur la période`}
            tone={m.jobs.dlqTotal > 0 ? "warning" : "success"}
            icon={Layers}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <CcSparkline points={m.audit.byDay} label="Audit / jour" tone="accent" />
          <CcSparkline points={m.sessions.createdByDay} label="Sessions / jour" tone="success" />
          <CcSparkline points={m.jobs.createdByDay} label="Jobs créés / jour" tone="neutral" />
          <CcSparkline
            points={m.jobs.failedByDay}
            label="Échecs / jour"
            tone={jobsFailed > 0 ? "danger" : "success"}
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <CcSection
            title="Actions d’audit les plus fréquentes"
            caption={`Top ${m.audit.topActions.length} sur ${m.days} jours.`}
          >
            {m.audit.topActions.length === 0 ? (
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Aucun événement sur la période.
              </p>
            ) : (
              <ul className="space-y-2">
                {m.audit.topActions.map((row) => (
                  <li key={row.action} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="a-mono truncate text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {row.action}
                      </span>
                      <span className="a-mono a-tabular text-[length:var(--a-text-sm)] text-a-fg">
                        {row.count}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-a-surface-4">
                      <div
                        className="h-full rounded-full bg-a-accent"
                        style={{ width: `${Math.max(3, (row.count / maxAction) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CcSection>

          <CcSection title="Jobs par statut" caption={`Créés sur ${m.days} jours.`}>
            <ul className="space-y-1.5">
              {Object.keys(JOB_STATUS_LABEL).map((status) => {
                const count = m.jobs.byStatus[status] ?? 0;
                return (
                  <li
                    key={status}
                    className="flex items-center justify-between gap-3 rounded-[var(--a-radius-sm)] border border-a-border-subtle px-2.5 py-1.5"
                  >
                    <span className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                      {JOB_STATUS_LABEL[status]}
                    </span>
                    <ABadge tone={JOB_STATUS_TONE[status] ?? "neutral"}>{count}</ABadge>
                  </li>
                );
              })}
            </ul>
          </CcSection>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <CcSection
            title="Ventes de clés (6 mois)"
            caption="Revenu enregistré par mois, hors clés révoquées."
            className="xl:col-span-2"
          >
            <div className="mb-3 flex flex-wrap gap-1.5">
              {Object.keys(KEY_STATUS_LABEL).map((status) => (
                <ABadge key={status} tone={status === "REVOKED" ? "danger" : status === "SOLD" ? "success" : "accent"}>
                  {KEY_STATUS_LABEL[status]} {m.keys.byStatus[status] ?? 0}
                </ABadge>
              ))}
            </div>
            <div className="grid grid-cols-6 items-end gap-2">
              {m.keys.revenueByMonth.map((row) => {
                const h = Math.max(4, Math.round((row.revenueCents / maxRevenue) * 100));
                return (
                  <div key={row.month} className="flex flex-col items-center gap-1">
                    <div className="flex h-24 w-full items-end">
                      <div
                        className="w-full rounded-t-[var(--a-radius-sm)] bg-a-accent/70"
                        style={{ height: `${h}%` }}
                        title={`${row.count} vente(s) · ${formatMoney(row.revenueCents, "TND")}`}
                      />
                    </div>
                    <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      {row.month.slice(2)}
                    </span>
                    <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                      {row.revenueCents > 0 ? formatMoney(row.revenueCents, "TND") : "—"}
                    </span>
                  </div>
                );
              })}
            </div>
          </CcSection>

          <CcSection title="Instance" caption="Volumétrie des données de référence.">
            <ul className="space-y-2 text-[length:var(--a-text-sm)]">
              <li className="flex items-center justify-between gap-3">
                <span className="text-a-fg-muted">Sociétés actives</span>
                <span className="a-mono a-tabular text-a-fg">
                  {m.instance.companiesByStatus.ACTIVE ?? 0}
                </span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-a-fg-muted">Sociétés verrouillées</span>
                <span className="a-mono a-tabular text-a-fg">
                  {m.instance.companiesByStatus.SUSPENDED ?? 0}
                </span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-a-fg-muted">Utilisateurs</span>
                <span className="a-mono a-tabular text-a-fg">{m.instance.users}</span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-a-fg-muted">Sites</span>
                <span className="a-mono a-tabular text-a-fg">{m.instance.sites}</span>
              </li>
            </ul>
            <p className="mt-3 flex items-center gap-2 text-[length:var(--a-text-xs)] text-a-fg-subtle">
              <Gauge className="h-3.5 w-3.5" strokeWidth={1.75} />
              Agrégats calculés à la lecture, sans table time-series.
            </p>
            <p className="mt-1 flex items-center gap-2 text-[length:var(--a-text-xs)] text-a-fg-subtle">
              <Banknote className="h-3.5 w-3.5" strokeWidth={1.75} />
              Revenu dérivé du registre des clés.
            </p>
          </CcSection>
        </div>
      </div>
    </>
  );
}
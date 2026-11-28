"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Archive,
  Cpu,
  Database,
  HardDrive,
  KeyRound,
  Layers,
  MonitorSmartphone,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Ticket,
  Timer,
} from "lucide-react";
import {
  AButton,
  AErrorState,
  AScreenHeader,
  ASkeleton,
  ABadge,
  ASoftTable,
  ASoftThead,
  ASoftTr,
  ASoftTh,
  ASoftTd,
} from "@/components/a";
import {
  BreakerBadge,
  CcBar,
  CcGauge,
  CcSection,
  CcStat,
  type CcTone,
} from "@/components/super-admin/cc-widgets";
import { fetchSaLicense, type SaLicenseOverview } from "@/lib/super-admin-license";
import { fetchSaKeys, formatMoney, type SaKeysStats } from "@/lib/super-admin-keys";
import { fetchSaSessions, type SaSessionsStats } from "@/lib/super-admin-access";
import { fetchSaBackups, type SaBackupsPayload } from "@/lib/super-admin-backups";
import {
  fetchSaMonitorSnapshot,
  formatBytes,
  formatSeconds,
  type SaMonitorSnapshot,
} from "@/lib/super-admin-thunder";

const POLL_MS = 5_000;

const LICENSE_STATUS_LABEL: Record<string, string> = {
  valid: "Valide",
  expiring: "Expire bientôt",
  expired: "Expirée",
  invalid: "Signature invalide",
};

function licenseTone(license: SaLicenseOverview | null): CcTone {
  if (!license || !license.configured) return "neutral";
  if (license.status === "invalid" || license.status === "expired") return "danger";
  if (license.status === "expiring") return "warning";
  return "success";
}

function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms)) return null;
  return Math.ceil(ms / 86_400_000);
}

function clock(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("fr-FR", { hour12: false });
}

export default function SuperAdminHomePage() {
  const [snapshot, setSnapshot] = useState<SaMonitorSnapshot | null>(null);
  const [license, setLicense] = useState<SaLicenseOverview | null>(null);
  const [keysStats, setKeysStats] = useState<SaKeysStats | null>(null);
  const [sessionsStats, setSessionsStats] = useState<SaSessionsStats | null>(null);
  const [backupsStats, setBackupsStats] = useState<SaBackupsPayload["stats"] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sessionLost, setSessionLost] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const load = useCallback(async (withLicense: boolean) => {
    setBusy(true);
    const [snapRes, licRes] = await Promise.all([
      fetchSaMonitorSnapshot(),
      withLicense
        ? fetchSaLicense()
        : Promise.resolve(null as Awaited<ReturnType<typeof fetchSaLicense>> | null),
    ]);

    if (!snapRes.ok) {
      if (snapRes.status === 401 || snapRes.status === 403) {
        setSessionLost(true);
      } else {
        setLoadError(snapRes.message);
      }
    } else {
      setSnapshot(snapRes.data);
      setUpdatedAt(new Date().toISOString());
      setLoadError(null);
      setSessionLost(false);
    }

    if (licRes?.ok) setLicense(licRes.data);
    if (withLicense) {
      const [keysRes, sessionsRes, backupsRes] = await Promise.all([
        fetchSaKeys(),
        fetchSaSessions(),
        fetchSaBackups(),
      ]);
      if (keysRes.ok) setKeysStats(keysRes.data.stats);
      if (sessionsRes.ok) setSessionsStats(sessionsRes.data.stats);
      if (backupsRes.ok) setBackupsStats(backupsRes.data.stats);
    }
    setBusy(false);
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  useEffect(() => {
    const id = setInterval(() => {
      if (pausedRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      void load(false);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  if (sessionLost) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Accueil" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState
            title="Session super-admin expirée"
            message="Reconnectez-vous au Control Center pour reprendre le monitoring."
          />
          <AButton asChild className="mt-4" variant="secondary">
            <Link href="/super-admin/login">Aller à la connexion</Link>
          </AButton>
        </div>
      </>
    );
  }

  if (!snapshot && busy) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Accueil" />
        <div className="grid gap-4 p-[var(--a-space-6)] sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <ASkeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      </>
    );
  }

  if (!snapshot) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Accueil" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState
            message={loadError ?? "Instantané Thunder indisponible."}
            onRetry={() => void load(true)}
            retryable
          />
        </div>
      </>
    );
  }

  const s = snapshot;
  const openBreakers = s.breakers.filter((b) => b.state !== "CLOSED").length;
  const cpuRatio =
    s.cpu.usageRatio ??
    (s.cpu.loadAvg1 != null && s.cpu.cores > 0 ? s.cpu.loadAvg1 / s.cpu.cores : null);
  const expiredIn = daysUntil(license?.expiresAt ?? null);
  const licenceValue = license?.configured
    ? (license.editionLabel ?? license.plan ?? "—")
    : "Non configurée";
  const licenceHint = license?.configured
    ? `${LICENSE_STATUS_LABEL[license.status ?? ""] ?? license.status} · ${
        expiredIn == null
          ? "sans échéance"
          : expiredIn < 0
            ? `expirée depuis ${Math.abs(expiredIn)} j`
            : `expire dans ${expiredIn} j`
      }`
    : "Tous les modules restent ouverts";
  const modulesLabel =
    license == null
      ? null
      : license.moduleKeys === "*"
        ? "Tous les modules"
        : Array.isArray(license.moduleKeys)
          ? `${license.moduleKeys.length} modules`
          : "—";

  return (
    <>
      <AScreenHeader
        kicker="Control Center · Plateforme"
        title="Accueil"
        description="Situation de l’instance : licence, ressources, Thunder et points d’attention."
        status={
          <ABadge tone={loadError ? "warning" : "success"}>
            {loadError ? "Lecture partielle" : "API connectée"}
          </ABadge>
        }
        primary={
          <div className="flex items-center gap-2">
            <AButton asChild variant="ghost" size="sm">
              <Link href="/super-admin/metrics">Métriques</Link>
            </AButton>
            <AButton
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void load(true)}
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Rafraîchir
            </AButton>
          </div>
        }
        more={
          <AButton
            variant="ghost"
            size="sm"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
          >
            {paused ? (
              <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            {paused ? "Reprendre" : "Pause"}
          </AButton>
        }
      />

      <div className="space-y-[var(--a-space-6)] p-[var(--a-space-6)]">
        {loadError ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-warning/40 bg-a-warning-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-warning-fg">
            {loadError} — données affichées : dernier instantané valide.
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <CcStat
            label="API"
            value={loadError ? "Dégradée" : "OK"}
            hint={`realm super_admin · maj ${clock(s.asOf)}`}
            tone={loadError ? "warning" : "success"}
            icon={Activity}
          />
          <CcStat
            label="Mode système"
            value={s.systemMode}
            hint={
              s.pressure.shedP4
                ? `Pression P4 — ${s.pressure.reason ?? "shed actif"}`
                : "Aucune pression (P4 non coupé)"
            }
            tone={s.pressure.shedP4 ? "warning" : "success"}
            icon={ShieldCheck}
          />
          <CcStat
            label="Licence"
            value={licenceValue}
            hint={licenceHint}
            tone={licenseTone(license)}
            icon={KeyRound}
          />
          <CcStat
            label="Files d’attente"
            value={`${s.jobs.pending} en attente`}
            hint={`${s.jobs.running} en cours · ${s.jobs.failed} échecs`}
            tone={s.jobs.failed > 0 || s.jobs.dlq > 0 ? "danger" : "neutral"}
            icon={Layers}
            footer={
              <div className="flex flex-wrap gap-1.5">
                <ABadge tone={s.jobs.dlq > 0 ? "danger" : "neutral"}>
                  DLQ {s.jobs.dlq}
                </ABadge>
                <ABadge tone={s.events.outboxDlq > 0 ? "danger" : "neutral"}>
                  Outbox DLQ {s.events.outboxDlq}
                </ABadge>
                <ABadge tone={openBreakers > 0 ? "warning" : "neutral"}>
                  Break {openBreakers}
                </ABadge>
              </div>
            }
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
          <CcGauge
            label="CPU"
            ratio={cpuRatio}
            detail={`${s.cpu.cores} cœurs · load ${s.cpu.loadAvg1 ?? "—"}`}
            caption="Charge processus hôte (1 min)"
          />
          <CcGauge
            label="RAM"
            ratio={s.ram.usageRatio}
            detail={`${formatBytes(s.ram.usedBytes)} / ${formatBytes(s.ram.totalBytes)}`}
            caption={`RSS processus ${formatBytes(s.ram.processRssBytes)}`}
          />
          <CcGauge
            label="Pool DB"
            ratio={s.db.poolUsageRatio}
            detail={s.db.ok ? "Postgres joignable" : "Postgres injoignable"}
            caption="Saturation du pool de connexions"
          />
          <article className="a-card rounded-[var(--a-radius-md)] p-[var(--a-space-4)]">
            <p className="flex items-center gap-2 text-[length:var(--a-text-xs)] font-medium uppercase tracking-wider text-a-fg-subtle">
              <Timer className="h-3.5 w-3.5" strokeWidth={1.75} />
              Runtime
            </p>
            <dl className="mt-3 space-y-1.5 text-[length:var(--a-text-sm)]">
              {(
                [
                  ["Workers", s.workers.enabled ? "actifs" : "désactivés"],
                  [
                    "Files / concurrence",
                    `${s.queues.length} · ${s.workers.queues
                      .map((q) => `${q.family}:${q.concurrency}`)
                      .join(" ")}`,
                  ],
                  ["Événements", `${s.events.eventsPerSecondEstimate}/s`],
                  ["API p95", s.api.p95Ms == null ? "—" : `${Math.round(s.api.p95Ms)} ms`],
                  ["Admission rejets", String(s.admission.rejectTotal)],
                  [
                    "Redis",
                    s.redis.configured
                      ? `${s.redis.ok ? "OK" : "KO"} · ${formatBytes(s.redis.usedMemoryBytes)}`
                      : "non configuré",
                  ],
                  ["Tracing", s.tracing.enabled ? s.tracing.tracerName : "désactivé"],
                ] as Array<[string, string]>
              ).map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-3">
                  <dt className="text-a-fg-muted">{k}</dt>
                  <dd className="a-mono a-tabular truncate text-right text-a-fg">{v}</dd>
                </div>
              ))}
            </dl>
          </article>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <CcSection
            title="Licence & limites"
            caption="Édition active, consommation et modules autorisés."
            actions={
              <>
                <AButton asChild variant="ghost" size="sm">
                  <Link href="/super-admin/modules">Modules</Link>
                </AButton>
                <AButton asChild variant="secondary" size="sm">
                  <Link href="/super-admin/license">Gérer la licence</Link>
                </AButton>
              </>
            }
          >
            {license ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <ABadge tone={licenseTone(license)}>
                    {license.configured
                      ? (license.editionLabel ?? license.plan ?? "—")
                      : "Aucune licence"}
                  </ABadge>
                  {license.configured ? (
                    <ABadge tone="neutral">
                      {LICENSE_STATUS_LABEL[license.status ?? ""] ?? license.status}
                    </ABadge>
                  ) : null}
                  {license.source ? (
                    <ABadge tone="neutral">
                      {license.source === "DEMO" ? "source démo" : "source signée"}
                    </ABadge>
                  ) : null}
                  {modulesLabel ? (
                    <ABadge tone="accent">{modulesLabel}</ABadge>
                  ) : null}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <CcBar
                    label="Sites"
                    used={license.usage.sites}
                    limit={license.limits?.maxSites}
                  />
                  <CcBar
                    label="Comptes"
                    used={license.usage.users}
                    limit={license.limits?.maxUsers}
                  />
                </div>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {license.configured
                    ? `Expiration ${
                        license.expiresAt
                          ? new Date(license.expiresAt).toLocaleDateString("fr-FR")
                          : "—"
                      }`
                    : "Tant qu’aucune licence n’est posée, l’API laisse tous les modules ouverts."}
                </p>
              </div>
            ) : (
              <ASkeleton className="h-32 w-full" />
            )}
          </CcSection>

          <CcSection
            title="Thunder — événements & disjoncteurs"
            caption="Outbox, débit et circuits de dépendances."
            actions={
              <AButton asChild variant="secondary" size="sm">
                <Link href="/super-admin/jobs">Jobs / DLQ</Link>
              </AButton>
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ["Outbox", String(s.events.outboxLag)],
                    ["Lag p95", formatSeconds(s.events.outboxLagSeconds.p95)],
                    ["Publiés / min", String(s.events.publishedLastMinute)],
                    ["Événements traités", String(s.events.processedEventRows)],
                  ] as Array<[string, string]>
                ).map(([k, v]) => (
                  <div
                    key={k}
                    className="rounded-[var(--a-radius-sm)] bg-a-surface-2 px-2.5 py-2"
                  >
                    <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">{k}</p>
                    <p className="a-mono a-tabular text-[length:var(--a-text-sm)] text-a-fg">
                      {v}
                    </p>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <p className="flex items-center gap-2 text-[length:var(--a-text-xs)] uppercase tracking-wider text-a-fg-subtle">
                  <Cpu className="h-3 w-3" strokeWidth={1.75} /> Disjoncteurs
                </p>
                <ul className="space-y-1.5">
                  {s.breakers.map((b) => (
                    <li
                      key={b.dependencyKey}
                      className="flex items-center justify-between gap-3 rounded-[var(--a-radius-sm)] border border-a-border-subtle px-2.5 py-1.5"
                    >
                      <span className="a-mono truncate text-[length:var(--a-text-sm)]">
                        {b.dependencyKey}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {b.failures} fail
                        </span>
                        <BreakerBadge state={b.state} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </CcSection>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <CcStat
            label="Clés & ventes"
            value={keysStats ? String(keysStats.total) : "—"}
            hint={
              keysStats
                ? `${keysStats.issued} émise(s) · ${keysStats.sold} vendue(s) · ${keysStats.active} active(s) · ${formatMoney(keysStats.revenueCents, keysStats.currency)}`
                : "Registre en cours de lecture…"
            }
            tone="accent"
            icon={Ticket}
            footer={
              <div className="flex flex-wrap gap-1.5">
                {keysStats ? (
                  <ABadge tone={keysStats.expired > 0 ? "warning" : "neutral"}>
                    Expirées {keysStats.expired}
                  </ABadge>
                ) : null}
                {keysStats ? (
                  <ABadge tone={keysStats.revoked > 0 ? "danger" : "neutral"}>
                    Révoquées {keysStats.revoked}
                  </ABadge>
                ) : null}
                <AButton asChild variant="ghost" size="sm">
                  <Link href="/super-admin/keys">Gérer les clés</Link>
                </AButton>
              </div>
            }
          />
          <CcStat
            label="Sessions actives"
            value={sessionsStats ? String(sessionsStats.total) : "—"}
            hint={
              sessionsStats
                ? `${sessionsStats.SUPER_ADMIN} super-admin · ${sessionsStats.BUSINESS} personnel · ${sessionsStats.CUSTOMER_PORTAL + sessionsStats.EMPLOYEE_PORTAL} portails`
                : "Sessions en cours de lecture…"
            }
            tone={sessionsStats && sessionsStats.SUPER_ADMIN > 1 ? "warning" : "neutral"}
            icon={MonitorSmartphone}
            footer={
              <div className="flex flex-wrap gap-1.5">
                {sessionsStats && sessionsStats.SUPER_ADMIN > 1 ? (
                  <ABadge tone="warning">{sessionsStats.SUPER_ADMIN} accès Control Center</ABadge>
                ) : null}
                <AButton asChild variant="ghost" size="sm">
                  <Link href="/super-admin/access">Sessions & accès</Link>
                </AButton>
              </div>
            }
          />
          <CcStat
            label="Sauvegardes"
            value={backupsStats ? String(backupsStats.total) : "—"}
            hint={
              backupsStats
                ? `${backupsStats.restorable} restaurable(s) · ${formatBytes(backupsStats.totalBytes)} · ${backupsStats.pendingRestores} restauration(s) en attente`
                : "Registre en cours de lecture…"
            }
            tone={backupsStats && backupsStats.failed30d > 0 ? "warning" : "neutral"}
            icon={Archive}
            footer={
              <div className="flex flex-wrap gap-1.5">
                {backupsStats && backupsStats.failed30d > 0 ? (
                  <ABadge tone="danger">{backupsStats.failed30d} échec(s) 30 j</ABadge>
                ) : null}
                {backupsStats && backupsStats.locked > 0 ? (
                  <ABadge tone="accent">{backupsStats.locked} verrouillée(s)</ABadge>
                ) : null}
                <AButton asChild variant="ghost" size="sm">
                  <Link href="/super-admin/backups">Registre des sauvegardes</Link>
                </AButton>
              </div>
            }
          />
        </div>

        <CcSection
          title="Files par famille"
          caption={
            updatedAt
              ? `Dernier instantané à ${clock(updatedAt)} · actualisation ${POLL_MS / 1000} s${paused ? " (en pause)" : ""}.`
              : undefined
          }
          actions={
            <AButton asChild variant="ghost" size="sm">
              <Link href="/super-admin/jobs">Tout voir</Link>
            </AButton>
          }
          bodyClassName="p-0"
        >
          <ASoftTable>
            <ASoftThead>
              <ASoftTr>
                <ASoftTh>Famille</ASoftTh>
                <ASoftTh numeric>En attente</ASoftTh>
                <ASoftTh numeric>En cours</ASoftTh>
                <ASoftTh numeric>Échecs</ASoftTh>
                <ASoftTh numeric>Pause module</ASoftTh>
              </ASoftTr>
            </ASoftThead>
            <tbody>
              {s.queues.map((q) => (
                <ASoftTr key={q.family}>
                  <ASoftTd className="a-mono">{q.family}</ASoftTd>
                  <ASoftTd numeric>{q.pending}</ASoftTd>
                  <ASoftTd numeric>{q.running}</ASoftTd>
                  <ASoftTd numeric className={q.failed > 0 ? "text-a-danger" : undefined}>
                    {q.failed}
                  </ASoftTd>
                  <ASoftTd
                    numeric
                    className={q.pausedByModule > 0 ? "text-a-warning" : undefined}
                  >
                    {q.pausedByModule}
                  </ASoftTd>
                </ASoftTr>
              ))}
              {s.queues.length === 0 ? (
                <ASoftTr>
                  <ASoftTd className="text-a-fg-muted">Aucune file enregistrée.</ASoftTd>
                  <ASoftTd numeric>—</ASoftTd>
                  <ASoftTd numeric>—</ASoftTd>
                  <ASoftTd numeric>—</ASoftTd>
                  <ASoftTd numeric>—</ASoftTd>
                </ASoftTr>
              ) : null}
            </tbody>
          </ASoftTable>
        </CcSection>

        <p className="flex flex-wrap items-center gap-4 text-[length:var(--a-text-xs)] text-a-fg-subtle">
          <span className="inline-flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5" strokeWidth={1.75} /> DB {s.db.ok ? "OK" : "KO"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <HardDrive className="h-3.5 w-3.5" strokeWidth={1.75} /> RSS{" "}
            {formatBytes(s.ram.processRssBytes)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5" strokeWidth={1.75} /> Admission{" "}
            {s.admission.rejectTotal} rejets
          </span>
        </p>
      </div>
    </>
  );
}

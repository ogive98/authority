"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertOctagon,
  Ban,
  CheckCircle2,
  Clock3,
  Inbox,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Timer,
  TriangleAlert,
  Workflow,
  Zap,
  ZapOff,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AConfirmDialog,
  AErrorState,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftThead,
  ASoftTr,
  ASoftTh,
  ASoftTd,
  ATabs,
} from "@/components/a";
import {
  BreakerBadge,
  CcSection,
  CcStat,
} from "@/components/super-admin/cc-widgets";
import {
  fetchSaDlq,
  fetchSaMonitorSnapshot,
  fetchSaOutboxDlq,
  forceOpenSaBreaker,
  formatSeconds,
  resetSaBreaker,
  type SaDlqItem,
  type SaMonitorSnapshot,
  type SaOutboxDlqItem,
  type SaThunderBreaker,
} from "@/lib/super-admin-thunder";

const POLL_MS = 5_000;

const TABS = [
  { id: "queues", label: "Files" },
  { id: "dlq", label: "DLQ jobs" },
  { id: "outbox", label: "DLQ outbox" },
  { id: "breakers", label: "Disjoncteurs" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function when(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("fr-FR", { hour12: false });
}

export default function SuperAdminJobsPage() {
  const [snapshot, setSnapshot] = useState<SaMonitorSnapshot | null>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const [tab, setTab] = useState<TabId>("queues");
  const [dlq, setDlq] = useState<SaDlqItem[]>([]);
  const [dlqCursor, setDlqCursor] = useState<string | null>(null);
  const [dlqLoading, setDlqLoading] = useState(false);
  const [dlqError, setDlqError] = useState<string | null>(null);

  const [outbox, setOutbox] = useState<SaOutboxDlqItem[]>([]);
  const [outboxCursor, setOutboxCursor] = useState<string | null>(null);
  const [outboxLoading, setOutboxLoading] = useState(false);
  const [outboxError, setOutboxError] = useState<string | null>(null);

  const [breakerAction, setBreakerAction] = useState<string | null>(null);
  const [breakerError, setBreakerError] = useState<string | null>(null);
  const [breakerFeedback, setBreakerFeedback] = useState<string | null>(null);
  const [openBreakerTarget, setOpenBreakerTarget] = useState<SaThunderBreaker | null>(
    null,
  );

  const loadSnapshot = useCallback(async () => {
    const res = await fetchSaMonitorSnapshot();
    if (!res.ok) {
      setSnapshotError(res.message);
      return;
    }
    setSnapshot(res.data);
    setSnapshotError(null);
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    const id = setInterval(() => {
      if (pausedRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      void loadSnapshot();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [loadSnapshot]);

  const loadDlq = useCallback(async (cursor?: string | null) => {
    setDlqLoading(true);
    setDlqError(null);
    const res = await fetchSaDlq(20, cursor);
    if (!res.ok) {
      setDlqError(res.message);
    } else {
      setDlq((prev) => (cursor ? [...prev, ...res.data.items] : res.data.items));
      setDlqCursor(res.data.nextCursor);
    }
    setDlqLoading(false);
  }, []);

  const loadOutbox = useCallback(async (cursor?: string | null) => {
    setOutboxLoading(true);
    setOutboxError(null);
    const res = await fetchSaOutboxDlq(20, cursor);
    if (!res.ok) {
      setOutboxError(res.message);
    } else {
      setOutbox((prev) => (cursor ? [...prev, ...res.data.items] : res.data.items));
      setOutboxCursor(res.data.nextCursor);
    }
    setOutboxLoading(false);
  }, []);

  useEffect(() => {
    if (tab === "dlq") void loadDlq();
    if (tab === "outbox") void loadOutbox();
  }, [tab, loadDlq, loadOutbox]);

  async function onResetBreaker(key: string) {
    setBreakerAction(key);
    setBreakerError(null);
    setBreakerFeedback(null);
    const res = await resetSaBreaker(key);
    if (!res.ok) setBreakerError(res.message);
    else {
      setBreakerFeedback(`Disjoncteur ${key} réinitialisé.`);
      await loadSnapshot();
    }
    setBreakerAction(null);
  }

  async function onForceOpen(key: string) {
    setBreakerAction(key);
    setBreakerError(null);
    setBreakerFeedback(null);
    const res = await forceOpenSaBreaker(key);
    if (!res.ok) setBreakerError(res.message);
    else {
      setBreakerFeedback(`Disjoncteur ${key} forcé en position ouverte.`);
      await loadSnapshot();
    }
    setBreakerAction(null);
  }

  if (!snapshot) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Jobs / DLQ" />
        <div className="space-y-4 p-[var(--a-space-6)]">
          {snapshotError ? (
            <AErrorState
              message={snapshotError}
              retryable
              onRetry={() => void loadSnapshot()}
            />
          ) : (
            <>
              <ASkeleton className="h-24 w-full" />
              <ASkeleton className="h-64 w-full" />
            </>
          )}
        </div>
      </>
    );
  }

  const s = snapshot;
  const openBreakers = s.breakers.filter((b) => b.state !== "CLOSED").length;
  const lagP95 = s.events.outboxLagSeconds.p95;

  return (
    <>
      <AScreenHeader
        kicker="Control Center · Thunder"
        title="Jobs / DLQ"
        description="Files d’attente, lettres mortes entrantes et sortantes, et disjoncteurs de dépendances."
        status={
          <ABadge tone={snapshotError ? "warning" : "success"}>
            {snapshotError ? "Lecture partielle" : `maj ${new Date(s.asOf).toLocaleTimeString("fr-FR", { hour12: false })}`}
          </ABadge>
        }
        primary={
          <AButton
            variant="secondary"
            size="sm"
            onClick={() => {
              void loadSnapshot();
              if (tab === "dlq") void loadDlq();
              if (tab === "outbox") void loadOutbox();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Rafraîchir
          </AButton>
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
        {snapshotError ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-warning/40 bg-a-warning-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-warning-fg">
            {snapshotError} — dernières valeurs connues affichées.
          </p>
        ) : null}
        {breakerFeedback ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-success/40 bg-a-success-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-success-fg">
            {breakerFeedback}
          </p>
        ) : null}
        {breakerError ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-danger/40 bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {breakerError}
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <CcStat
            label="En attente"
            value={String(s.jobs.pending)}
            hint={`${s.jobs.pausedByModule} en pause module`}
            tone={s.jobs.pending > 100 ? "warning" : "neutral"}
            icon={Inbox}
          />
          <CcStat
            label="En cours"
            value={String(s.jobs.running)}
            hint="Exécution active"
            tone="accent"
            icon={Loader2}
          />
          <CcStat
            label="Échecs"
            value={String(s.jobs.failed)}
            hint={`${s.jobs.cancelled} annulés · ${s.jobs.completed} terminés`}
            tone={s.jobs.failed > 0 ? "danger" : "success"}
            icon={AlertOctagon}
          />
          <CcStat
            label="DLQ"
            value={String(s.jobs.dlq)}
            hint={`Outbox DLQ ${s.events.outboxDlq} · lag ${formatSeconds(lagP95)}`}
            tone={s.jobs.dlq > 0 || s.events.outboxDlq > 0 ? "danger" : "success"}
            icon={TriangleAlert}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <CcStat
            label="Outbox non publié"
            value={String(s.events.outboxLag)}
            hint={`p50 ${formatSeconds(s.events.outboxLagSeconds.p50)} · p99 ${formatSeconds(s.events.outboxLagSeconds.p99)}`}
            tone={lagP95 != null && lagP95 > 300 ? "danger" : lagP95 != null && lagP95 > 60 ? "warning" : "success"}
            icon={Timer}
          />
          <CcStat
            label="Débit événements"
            value={`${s.events.eventsPerSecondEstimate}/s`}
            hint={`${s.events.publishedLastMinute} publiés / min`}
            tone="accent"
            icon={Zap}
          />
          <CcStat
            label="Rejets admission"
            value={String(s.admission.rejectTotal)}
            hint="Depuis le démarrage du processus"
            tone={s.admission.rejectTotal > 0 ? "warning" : "success"}
            icon={Ban}
          />
          <CcStat
            label="Disjoncteurs ouverts"
            value={String(openBreakers)}
            hint={`${s.breakers.length} dépendances suivies`}
            tone={openBreakers > 0 ? "danger" : "success"}
            icon={openBreakers > 0 ? ZapOff : CheckCircle2}
          />
        </div>

        <CcSection
          title="Thunder"
          caption={`Instantané ${new Date(s.asOf).toLocaleTimeString("fr-FR", { hour12: false })} · actualisation ${POLL_MS / 1000} s${paused ? " (en pause)" : ""} · mode ${s.systemMode}`}
          actions={
            <ATabs
              items={TABS.map((t) =>
                t.id === "dlq"
                  ? { ...t, label: `DLQ jobs (${s.jobs.dlq})` }
                  : t.id === "outbox"
                    ? { ...t, label: `DLQ outbox (${s.events.outboxDlq})` }
                    : t.id === "breakers"
                      ? { ...t, label: `Disjoncteurs (${openBreakers})` }
                      : t,
              )}
              value={tab}
              onValueChange={(id) => setTab(id as TabId)}
              ariaLabel="Sections Thunder"
            />
          }
          bodyClassName="p-0"
        >
          {tab === "queues" ? (
            <div className="space-y-0">
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Famille</ASoftTh>
                    <ASoftTh numeric>En attente</ASoftTh>
                    <ASoftTh numeric>En cours</ASoftTh>
                    <ASoftTh numeric>Échecs</ASoftTh>
                    <ASoftTh numeric>Pause module</ASoftTh>
                    <ASoftTh numeric>Concurrence</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {s.queues.map((q) => {
                    const worker = s.workers.queues.find((w) => w.family === q.family);
                    return (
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
                        <ASoftTd numeric>{worker?.concurrency ?? "—"}</ASoftTd>
                      </ASoftTr>
                    );
                  })}
                  {s.queues.length === 0 ? (
                    <ASoftTr>
                      <ASoftTd className="text-a-fg-muted">Aucune file enregistrée.</ASoftTd>
                      <ASoftTd numeric>—</ASoftTd>
                      <ASoftTd numeric>—</ASoftTd>
                      <ASoftTd numeric>—</ASoftTd>
                      <ASoftTd numeric>—</ASoftTd>
                      <ASoftTd numeric>—</ASoftTd>
                    </ASoftTr>
                  ) : null}
                </tbody>
              </ASoftTable>
              <div className="grid gap-4 border-t border-a-border-subtle p-[var(--a-space-4)] lg:grid-cols-3">
                <div>
                  <p className="text-[length:var(--a-text-xs)] uppercase tracking-wider text-a-fg-subtle">
                    Admission par motif
                  </p>
                  <ul className="mt-2 space-y-1 text-[length:var(--a-text-sm)]">
                    {Object.entries(s.admission.rejectByReason).length === 0 ? (
                      <li className="text-a-fg-muted">Aucun rejet enregistré.</li>
                    ) : (
                      Object.entries(s.admission.rejectByReason).map(([reason, count]) => (
                        <li key={reason} className="flex justify-between gap-3">
                          <span className="a-mono text-a-fg-muted">{reason}</span>
                          <span className="a-mono a-tabular text-a-fg">{count}</span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
                <div>
                  <p className="text-[length:var(--a-text-xs)] uppercase tracking-wider text-a-fg-subtle">
                    Compteurs métriques
                  </p>
                  <ul className="mt-2 space-y-1 text-[length:var(--a-text-sm)]">
                    {(
                      [
                        ["Succès", s.metrics.jobSuccessTotal],
                        ["Échecs", s.metrics.jobFailTotal],
                        ["Retries", s.metrics.jobRetryTotal],
                        ["Rejets", s.metrics.admissionRejectTotal],
                      ] as Array<[string, number]>
                    ).map(([k, v]) => (
                      <li key={k} className="flex justify-between gap-3">
                        <span className="text-a-fg-muted">{k}</span>
                        <span className="a-mono a-tabular text-a-fg">{v}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="text-[length:var(--a-text-xs)] uppercase tracking-wider text-a-fg-subtle">
                    Workers & API
                  </p>
                  <ul className="mt-2 space-y-1 text-[length:var(--a-text-sm)]">
                    <li className="flex justify-between gap-3">
                      <span className="text-a-fg-muted">Workers</span>
                      <span className="a-mono text-a-fg">
                        {s.workers.enabled ? "actifs" : "désactivés"}
                      </span>
                    </li>
                    <li className="flex justify-between gap-3">
                      <span className="text-a-fg-muted">API p95</span>
                      <span className="a-mono a-tabular text-a-fg">
                        {s.api.p95Ms == null ? "—" : `${Math.round(s.api.p95Ms)} ms`}
                      </span>
                    </li>
                    <li className="flex justify-between gap-3">
                      <span className="text-a-fg-muted">Scrape</span>
                      <span className="a-mono text-a-fg">{s.metrics.scrapePath}</span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          ) : null}

          {tab === "dlq" ? (
            <div>
              {dlqError ? (
                <p className="p-[var(--a-space-4)] text-[length:var(--a-text-sm)] text-a-danger">
                  {dlqError}
                </p>
              ) : null}
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Reçu</ASoftTh>
                    <ASoftTh>Job</ASoftTh>
                    <ASoftTh>File</ASoftTh>
                    <ASoftTh numeric>Tentatives</ASoftTh>
                    <ASoftTh>Dernière erreur</ASoftTh>
                    <ASoftTh className="text-right">Actions</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {dlq.map((item) => (
                    <ASoftTr key={item.id}>
                      <ASoftTd className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {when(item.createdAt)}
                      </ASoftTd>
                      <ASoftTd className="a-mono text-[length:var(--a-text-xs)]">
                        {item.jobType}
                      </ASoftTd>
                      <ASoftTd>{item.queue}</ASoftTd>
                      <ASoftTd numeric className={item.attempts > 1 ? "text-a-warning" : undefined}>
                        {item.attempts}
                      </ASoftTd>
                      <ASoftTd>
                        <span
                          className="block max-w-[420px] truncate text-[length:var(--a-text-xs)] text-a-danger"
                          title={item.lastError}
                        >
                          {item.lastError}
                        </span>
                      </ASoftTd>
                      <ASoftTd className="text-right">
                        <AButton
                          size="sm"
                          variant="ghost"
                          onClick={() => void loadDlq()}
                          title="Recharger la liste"
                        >
                          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </AButton>
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                  {dlq.length === 0 && !dlqLoading ? (
                    <ASoftTr>
                      <ASoftTd className="text-a-fg-muted" colSpan={6}>
                        Aucune lettre morte côté jobs.
                      </ASoftTd>
                    </ASoftTr>
                  ) : null}
                </tbody>
              </ASoftTable>
              <div className="flex items-center justify-between gap-3 border-t border-a-border-subtle px-[var(--a-space-4)] py-2">
                <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {dlq.length} entrée(s) chargée(s)
                </span>
                <AButton
                  size="sm"
                  variant="secondary"
                  disabled={!dlqCursor || dlqLoading}
                  onClick={() => void loadDlq(dlqCursor)}
                >
                  {dlqLoading ? "Chargement…" : "Charger plus"}
                </AButton>
              </div>
            </div>
          ) : null}

          {tab === "outbox" ? (
            <div>
              {outboxError ? (
                <p className="p-[var(--a-space-4)] text-[length:var(--a-text-sm)] text-a-danger">
                  {outboxError}
                </p>
              ) : null}
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Échec</ASoftTh>
                    <ASoftTh>Événement</ASoftTh>
                    <ASoftTh>Agrégat</ASoftTh>
                    <ASoftTh numeric>Tentatives</ASoftTh>
                    <ASoftTh>Dernière erreur</ASoftTh>
                    <ASoftTh className="text-right">Actions</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {outbox.map((item) => (
                    <ASoftTr key={item.id}>
                      <ASoftTd className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {when(item.failedAt)}
                      </ASoftTd>
                      <ASoftTd>
                        <span className="a-mono text-[length:var(--a-text-xs)]">
                          {item.eventType}
                        </span>
                        <span className="block text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          v{item.eventVersion}
                        </span>
                      </ASoftTd>
                      <ASoftTd>
                        <span className="a-mono text-[length:var(--a-text-xs)]">
                          {item.aggregateType}
                        </span>
                        <span className="a-mono block max-w-[220px] truncate text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          {item.aggregateId}
                        </span>
                      </ASoftTd>
                      <ASoftTd
                        numeric
                        className={item.publishAttempts > 1 ? "text-a-warning" : undefined}
                      >
                        {item.publishAttempts}
                      </ASoftTd>
                      <ASoftTd>
                        <span
                          className="block max-w-[420px] truncate text-[length:var(--a-text-xs)] text-a-danger"
                          title={item.lastError}
                        >
                          {item.lastError}
                        </span>
                      </ASoftTd>
                      <ASoftTd className="text-right">
                        <AButton
                          size="sm"
                          variant="ghost"
                          onClick={() => void loadOutbox()}
                          title="Recharger la liste"
                        >
                          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </AButton>
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                  {outbox.length === 0 && !outboxLoading ? (
                    <ASoftTr>
                      <ASoftTd className="text-a-fg-muted" colSpan={6}>
                        Aucune lettre morte côté outbox.
                      </ASoftTd>
                    </ASoftTr>
                  ) : null}
                </tbody>
              </ASoftTable>
              <div className="flex items-center justify-between gap-3 border-t border-a-border-subtle px-[var(--a-space-4)] py-2">
                <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {outbox.length} entrée(s) chargée(s)
                </span>
                <AButton
                  size="sm"
                  variant="secondary"
                  disabled={!outboxCursor || outboxLoading}
                  onClick={() => void loadOutbox(outboxCursor)}
                >
                  {outboxLoading ? "Chargement…" : "Charger plus"}
                </AButton>
              </div>
            </div>
          ) : null}

          {tab === "breakers" ? (
            <ASoftTable>
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>Dépendance</ASoftTh>
                  <ASoftTh>État</ASoftTh>
                  <ASoftTh numeric>Échecs</ASoftTh>
                  <ASoftTh>Ouvert depuis</ASoftTh>
                  <ASoftTh className="text-right">Actions</ASoftTh>
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {s.breakers.map((b) => {
                  const busyRow = breakerAction === b.dependencyKey;
                  return (
                    <ASoftTr key={b.dependencyKey}>
                      <ASoftTd className="a-mono">{b.dependencyKey}</ASoftTd>
                      <ASoftTd>
                        <BreakerBadge state={b.state} />
                      </ASoftTd>
                      <ASoftTd
                        numeric
                        className={b.failures > 0 ? "text-a-warning" : undefined}
                      >
                        {b.failures}
                      </ASoftTd>
                      <ASoftTd className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {when(b.openedAt)}
                      </ASoftTd>
                      <ASoftTd>
                        <div className="flex justify-end gap-2">
                          <AButton
                            size="sm"
                            variant="danger"
                            disabled={busyRow || b.state === "OPEN"}
                            onClick={() => setOpenBreakerTarget(b)}
                          >
                            Forcer l’ouverture
                          </AButton>
                          <AButton
                            size="sm"
                            variant="secondary"
                            disabled={busyRow}
                            onClick={() => void onResetBreaker(b.dependencyKey)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Réinitialiser
                          </AButton>
                        </div>
                      </ASoftTd>
                    </ASoftTr>
                  );
                })}
                {s.breakers.length === 0 ? (
                  <ASoftTr>
                    <ASoftTd className="text-a-fg-muted" colSpan={5}>
                      Aucune dépendance surveillée.
                    </ASoftTd>
                  </ASoftTr>
                ) : null}
              </tbody>
            </ASoftTable>
          ) : null}
        </CcSection>

        <p className="flex flex-wrap items-center gap-4 text-[length:var(--a-text-xs)] text-a-fg-subtle">
          <span className="inline-flex items-center gap-1.5">
            <Workflow className="h-3.5 w-3.5" strokeWidth={1.75} /> Workers{" "}
            {s.workers.enabled ? "actifs" : "désactivés"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5" strokeWidth={1.75} /> Admission{" "}
            {s.admission.rejectTotal}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className="h-3.5 w-3.5" strokeWidth={1.75} /> Outbox p99{" "}
            {formatSeconds(s.events.outboxLagSeconds.p99)}
          </span>
        </p>
      </div>

      <AConfirmDialog
        open={openBreakerTarget != null}
        onOpenChange={(open) => {
          if (!open) setOpenBreakerTarget(null);
        }}
        risk="generic"
        title="Forcer l’ouverture du disjoncteur"
        consequence={
          openBreakerTarget
            ? `${openBreakerTarget.dependencyKey} passera immédiatement en OPEN : les appels à cette dépendance échoueront en fail-fast jusqu’à réinitialisation.`
            : ""
        }
        confirmLabel="Forcer"
        onConfirm={async () => {
          if (openBreakerTarget) await onForceOpen(openBreakerTarget.dependencyKey);
          setOpenBreakerTarget(null);
        }}
      />
    </>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Download,
  HardDrive,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AConfirmDialog,
  AEmptyState,
  AErrorState,
  AInput,
  AScreenHeader,
  ASkeleton,
} from "@/components/a";
import { CcSection, CcStat, type CcTone } from "@/components/super-admin/cc-widgets";
import {
  BACKUP_SCOPES,
  BACKUP_STATUSES,
  fetchSaBackups,
  formatBytes,
  formatSaDateTime,
  saBackupDownloadUrl,
  verifySaBackup,
  type SaBackupsPayload,
} from "@/lib/super-admin-backups";

const STATUS_TONE: Record<string, CcTone> = {
  REQUESTED: "neutral",
  QUEUED: "neutral",
  RUNNING: "warning",
  VERIFYING: "warning",
  VERIFIED: "success",
  FAILED: "danger",
  CORRUPTED: "danger",
  LOCKED: "accent",
};

const HEALTH_TONE: Record<string, CcTone> = {
  UNKNOWN: "neutral",
  HEALTHY: "success",
  DEGRADED: "warning",
  UNAVAILABLE: "danger",
};

const RESTORE_TONE: Record<string, CcTone> = {
  REQUESTED: "warning",
  PENDING_SECOND_APPROVAL: "warning",
  AUTHORIZED: "accent",
  DRY_VALIDATED: "accent",
  APPLYING: "warning",
  APPLIED: "success",
  HEALTH_FAILED: "danger",
  FAILED: "danger",
  CANCELLED: "neutral",
};

const SCOPE_LABEL: Record<string, string> = {
  CONFIGURATION: "Configuration",
  DATABASE: "Base de données",
  SPECIFIC_FOLDERS: "Dossiers métier",
};

export default function SuperAdminBackupsPage() {
  const [payload, setPayload] = useState<SaBackupsPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stepUpCode, setStepUpCode] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [scopeFilter, setScopeFilter] = useState<string>("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoadError(null);
    const res = await fetchSaBackups();
    if (!res.ok) {
      setLoadError(res.message);
      return;
    }
    setPayload(res.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const items = payload?.items ?? [];
    const needle = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter && item.status !== statusFilter) return false;
      if (scopeFilter && item.scope !== scopeFilter) return false;
      if (needle) {
        const hay = `${item.company.code} ${item.company.legalName} ${item.label ?? ""} ${item.destination?.name ?? ""}`;
        if (!hay.toLowerCase().includes(needle)) return false;
      }
      return true;
    });
  }, [payload, statusFilter, scopeFilter, search]);

  async function onVerify(id: string) {
    if (busyId) return;
    setBusyId(id);
    setFeedback(null);
    setActionError(null);
    const res = await verifySaBackup(id, stepUpCode.trim() || undefined);
    if (!res.ok) setActionError(res.message);
    else {
      if (res.data.item?.status === "VERIFIED") {
        setFeedback(
          `Vérification terminée : vérifiée${res.data.item.restorable ? " · restaurable" : ""}.`,
        );
      } else {
        setActionError(`Vérification terminée : ${res.data.item?.status ?? "inconnu"}.`);
      }
      await load();
    }
    setBusyId(null);
  }

  if (loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Sauvegardes" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState message={loadError} retryable onRetry={() => void load()} />
        </div>
      </>
    );
  }

  if (!payload) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Sauvegardes" />
        <div className="p-[var(--a-space-6)]">
          <ASkeleton className="h-56 w-full" />
        </div>
      </>
    );
  }

  const { stats } = payload;

  return (
    <>
      <AScreenHeader
        kicker="Control Center · Données"
        title="Sauvegardes"
        description="Registre inter-sociétés des sauvegardes, vérification à distance et téléchargement des archives métier vérifiées. Les dumps système (configuration / base) ne sont pas téléchargeables — politique de la plateforme."
        status={<ABadge tone="neutral">{stepUpCode ? "TOTP saisi" : "TOTP requis en prod"}</ABadge>}
        primary={
          <AButton variant="secondary" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Rafraîchir
          </AButton>
        }
      />

      <div className="space-y-[var(--a-space-6)] p-[var(--a-space-6)]">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <CcStat
            label="Sauvegardes"
            value={String(stats.total)}
            hint="Toutes sociétés, non supprimées"
            tone="accent"
            icon={Archive}
          />
          <CcStat
            label="Restaurables"
            value={String(stats.restorable)}
            hint="Artefact vérifié installable"
            tone="success"
            icon={ShieldCheck}
          />
          <CcStat
            label="Échecs 30 j"
            value={String(stats.failed30d)}
            hint="FAILED + CORRUPTED"
            tone={stats.failed30d > 0 ? "danger" : "neutral"}
            icon={AlertTriangle}
          />
          <CcStat
            label="Volume total"
            value={formatBytes(stats.totalBytes)}
            hint="Somme des tailles connues"
            tone="neutral"
            icon={HardDrive}
          />
          <CcStat
            label="Restaurations en attente"
            value={String(stats.pendingRestores)}
            hint="Duo-approbation en cours"
            tone={stats.pendingRestores > 0 ? "warning" : "neutral"}
            icon={RotateCcw}
          />
        </div>

        <section className="a-card flex flex-wrap items-end gap-4 p-[var(--a-space-4)]">
          <label className="flex w-[220px] flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Statut</span>
            <select
              className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Tous</option>
              {BACKUP_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="flex w-[220px] flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Portée</span>
            <select
              className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
            >
              <option value="">Toutes</option>
              {BACKUP_SCOPES.map((s) => (
                <option key={s} value={s}>
                  {SCOPE_LABEL[s] ?? s}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-[240px] flex-1 flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Recherche</span>
            <AInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Société, libellé, destination…"
            />
          </label>
          <label className="flex w-[180px] flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Code TOTP</span>
            <AInput
              value={stepUpCode}
              onChange={(e) => setStepUpCode(e.target.value)}
              placeholder="123456"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="a-mono"
            />
          </label>
        </section>

        {feedback ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-success/40 bg-a-success-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-success-fg">
            {feedback}
          </p>
        ) : null}
        {actionError ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-danger/40 bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {actionError}
          </p>
        ) : null}

        <CcSection
          title="Registre"
          caption={`${filtered.length} sur ${payload.items.length} ligne(s) chargée(s) — ${stats.total} au total`}
        >
          {filtered.length === 0 ? (
            <AEmptyState
              title="Aucune sauvegarde"
              description="Aucune ligne ne correspond aux filtres ou le registre est vide."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-[length:var(--a-text-sm)]">
                <thead>
                  <tr className="border-b border-a-border-subtle text-[length:var(--a-text-xs)] text-a-fg-muted">
                    <th className="py-2 pr-3 font-medium">Société</th>
                    <th className="py-2 pr-3 font-medium">Libellé / portée</th>
                    <th className="py-2 pr-3 font-medium">Statut</th>
                    <th className="py-2 pr-3 font-medium">Taille</th>
                    <th className="py-2 pr-3 font-medium">Créée / terminée</th>
                    <th className="py-2 pr-3 font-medium">Destination</th>
                    <th className="py-2 pr-3 font-medium">Empreinte</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => (
                    <tr key={item.id} className="border-b border-a-border-subtle/60 align-top">
                      <td className="py-2.5 pr-3">
                        <p className="text-a-fg">{item.company.legalName}</p>
                        <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          {item.company.code}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <p className="text-a-fg">{item.label ?? "Sans libellé"}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <ABadge tone="neutral">{SCOPE_LABEL[item.scope] ?? item.scope}</ABadge>
                          {item.restorable ? <ABadge tone="success">restaurable</ABadge> : null}
                          {item.locked ? <ABadge tone="accent">verrouillée</ABadge> : null}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <ABadge tone={STATUS_TONE[item.status] ?? "neutral"}>{item.status}</ABadge>
                        {item.errorMessage ? (
                          <p className="mt-1 max-w-[220px] text-[length:var(--a-text-xs)] text-a-danger-fg">
                            {item.errorMessage}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3 text-a-fg-muted">{formatBytes(item.sizeBytes)}</td>
                      <td className="py-2.5 pr-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
                        <p>{formatSaDateTime(item.createdAt)}</p>
                        <p className="text-a-fg-subtle">{formatSaDateTime(item.completedAt)}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        {item.destination ? (
                          <span className="flex flex-col gap-1">
                            <span className="text-a-fg-muted">{item.destination.name}</span>
                            <ABadge
                              tone={HEALTH_TONE[item.destination.healthStatus] ?? "neutral"}
                            >
                              {item.destination.healthStatus.toLowerCase()}
                            </ABadge>
                          </span>
                        ) : (
                          <span className="text-a-fg-subtle">—</span>
                        )}
                      </td>
                      <td className="a-mono py-2.5 pr-3 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        {item.checksumPrefix ? `${item.checksumPrefix}…` : "—"}
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {item.hasArtifact ? (
                            <AButton
                              size="sm"
                              variant="secondary"
                              disabled={busyId === item.id}
                              onClick={() => setVerifyTarget(item.id)}
                            >
                              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Vérifier
                            </AButton>
                          ) : null}
                          {item.downloadable ? (
                            <a
                              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--a-radius-sm)] border border-a-border-subtle px-2.5 text-[length:var(--a-text-xs)] text-a-fg-muted hover:bg-a-surface-3 hover:text-a-fg"
                              href={saBackupDownloadUrl(item.id)}
                            >
                              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Télécharger
                            </a>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CcSection>

        <div className="grid gap-4 xl:grid-cols-2">
          <CcSection title="Destinations" caption={`${payload.destinations.length} destination(s)`}>
            {payload.destinations.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucune destination configurée.
              </p>
            ) : (
              <ul className="space-y-2">
                {payload.destinations.map((d) => (
                  <li
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--a-radius-sm)] border border-a-border-subtle px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[length:var(--a-text-sm)] text-a-fg">
                        {d.name}{" "}
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          {d.type}
                        </span>
                      </p>
                      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {d.company.legalName} · {d.company.code}
                      </p>
                    </div>
                    <span className="flex items-center gap-1.5">
                      <ABadge tone={HEALTH_TONE[d.healthStatus] ?? "neutral"}>
                        {d.healthStatus.toLowerCase()}
                      </ABadge>
                      <ABadge tone={d.enabled ? "success" : "neutral"}>
                        {d.enabled ? "active" : "désactivée"}
                      </ABadge>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CcSection>

          <CcSection
            title="Restaurations récentes"
            caption="Duo-approbation — lecture seule ici, l’exécution reste au workflow métier"
          >
            {payload.restoreRequests.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucune demande de restauration.
              </p>
            ) : (
              <ul className="space-y-2">
                {payload.restoreRequests.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--a-radius-sm)] border border-a-border-subtle px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[length:var(--a-text-sm)] text-a-fg">
                        {r.backup?.label ?? "Sauvegarde sans libellé"}
                      </p>
                      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {r.company.legalName} · demandée {formatSaDateTime(r.requestedAt)}
                      </p>
                    </div>
                    <ABadge tone={RESTORE_TONE[r.status] ?? "neutral"}>{r.status}</ABadge>
                  </li>
                ))}
              </ul>
            )}
          </CcSection>
        </div>
      </div>

      <AConfirmDialog
        open={verifyTarget != null}
        onOpenChange={(open) => {
          if (!open) setVerifyTarget(null);
        }}
        risk="generic"
        title="Vérifier cette sauvegarde"
        consequence="L’artefact sera re-haché (SHA-256) et la sauvegarde passera en VERIFIED ou CORRUPTED. Cette opération peut être lourde sur un gros dump."
        confirmLabel="Vérifier"
        onConfirm={async () => {
          if (verifyTarget) await onVerify(verifyTarget);
          setVerifyTarget(null);
        }}
      />
    </>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  Download,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AErrorState,
  AInput,
  AScreenHeader,
  ASkeleton,
} from "@/components/a";
import { CcSection } from "@/components/super-admin/cc-widgets";
import { fetchSaCompanies, type SaCompany } from "@/lib/super-admin-modules";
import {
  fetchSaAudit,
  fetchSaAuditIntegrity,
  formatSaTimestamp,
  saAuditExportUrl,
  type SaAuditEvent,
  type SaAuditIntegrity,
} from "@/lib/super-admin-audit";

const PAGE_SIZE = 100;

export default function SuperAdminAuditPage() {
  const [companies, setCompanies] = useState<SaCompany[] | null>(null);
  const [companyId, setCompanyId] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [events, setEvents] = useState<SaAuditEvent[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [integrityCompanyId, setIntegrityCompanyId] = useState("");
  const [integrity, setIntegrity] = useState<SaAuditIntegrity | null>(null);
  const [integrityBusy, setIntegrityBusy] = useState(false);
  const [integrityError, setIntegrityError] = useState<string | null>(null);

  const loadCompanies = useCallback(async () => {
    const res = await fetchSaCompanies();
    if (!res.ok) {
      setLoadError(res.message);
      return;
    }
    setCompanies(res.data.items);
    setIntegrityCompanyId((current) => current || (res.data.items[0]?.id ?? ""));
  }, []);

  const load = useCallback(
    async (cursor?: string) => {
      if (cursor) setLoadingMore(true);
      else {
        setEvents(null);
        setLoadError(null);
      }
      const res = await fetchSaAudit({
        companyId: companyId || undefined,
        action: action.trim() || undefined,
        from: from || undefined,
        to: to || undefined,
        take: PAGE_SIZE,
        cursor,
      });
      if (!res.ok) {
        setLoadError(res.message);
        setLoadingMore(false);
        return;
      }
      if (cursor) {
        setEvents((current) => [...(current ?? []), ...res.data.events]);
      } else {
        setEvents(res.data.events);
      }
      setNextCursor(res.data.nextCursor);
      setLoadingMore(false);
    },
    [companyId, action, from, to],
  );

  useEffect(() => {
    void loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onIntegrity() {
    if (!integrityCompanyId || integrityBusy) return;
    setIntegrityBusy(true);
    setIntegrityError(null);
    setIntegrity(null);
    const res = await fetchSaAuditIntegrity(integrityCompanyId);
    if (!res.ok) setIntegrityError(res.message);
    else setIntegrity(res.data);
    setIntegrityBusy(false);
  }

  if (loadError && !events) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Journal d’audit" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState message={loadError} retryable onRetry={() => void load()} />
        </div>
      </>
    );
  }

  if (!companies || !events) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Journal d’audit" />
        <div className="p-[var(--a-space-6)]">
          <ASkeleton className="h-56 w-full" />
        </div>
      </>
    );
  }

  return (
    <>
      <AScreenHeader
        kicker="Control Center · Traçabilité"
        title="Journal d’audit"
        description="Journal chaîné (SHA-256) toutes sociétés : actions du Control Center et de l’ERP. Lecture seule, export CSV tracé, vérification d’intégrité par société."
        primary={
          <div className="flex items-center gap-2">
            <AButton asChild variant="secondary" size="sm">
              <a href={saAuditExportUrl({ companyId: companyId || undefined, action: action.trim() || undefined, from: from || undefined, to: to || undefined })}>
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                Export CSV
              </a>
            </AButton>
            <AButton variant="secondary" size="sm" onClick={() => void load()}>
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Rafraîchir
            </AButton>
          </div>
        }
      />

      <div className="space-y-[var(--a-space-6)] p-[var(--a-space-6)]">
        <section className="a-card flex flex-wrap items-end gap-4 p-[var(--a-space-4)]">
          <label className="flex min-w-[240px] flex-1 flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Société</span>
            <select
              className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
            >
              <option value="">Toutes les sociétés (+ plateforme)</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.legalName} ({c.code})
                </option>
              ))}
            </select>
          </label>
          <label className="flex w-[220px] flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Action (préfixe)</span>
            <AInput
              value={action}
              onChange={(e) => setAction(e.target.value)}
              placeholder="super_admin."
              className="a-mono"
            />
          </label>
          <label className="flex w-[170px] flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Du</span>
            <input
              type="date"
              className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="flex w-[170px] flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Au</span>
            <input
              type="date"
              className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </section>

        {loadError && events ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-danger/40 bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {loadError}
          </p>
        ) : null}

        <CcSection
          title="Événements"
          caption={`${events.length} événement(s) chargé(s)${nextCursor ? " — suite disponible" : ""}`}
        >
          {events.length === 0 ? (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Aucun événement pour ces filtres.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-left text-[length:var(--a-text-sm)]">
                <thead>
                  <tr className="border-b border-a-border-subtle text-[length:var(--a-text-xs)] text-a-fg-muted">
                    <th className="py-2 pr-3 font-medium">Horodatage</th>
                    <th className="py-2 pr-3 font-medium">Société</th>
                    <th className="py-2 pr-3 font-medium">Action</th>
                    <th className="py-2 pr-3 font-medium">Acteur</th>
                    <th className="py-2 pr-3 font-medium">Entité</th>
                    <th className="py-2 pr-3 font-medium">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event) => (
                    <tr key={event.id} className="border-b border-a-border-subtle/60 align-top">
                      <td className="py-2 pr-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {formatSaTimestamp(event.occurredAt)}
                      </td>
                      <td className="py-2 pr-3 text-[length:var(--a-text-xs)]">
                        <p className="text-a-fg-muted">{event.company.legalName}</p>
                        <p className="a-mono text-a-fg-subtle">{event.company.code}</p>
                      </td>
                      <td className="a-mono py-2 pr-3 text-[length:var(--a-text-xs)] text-a-fg">
                        {event.action}
                        {event.mode ? (
                          <span className="ml-1.5 text-a-fg-subtle">({event.mode})</span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {event.actorName ?? (event.actorUserId ? event.actorUserId.slice(0, 8) : "système")}
                      </td>
                      <td className="py-2 pr-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {event.entityType ? (
                          <span className="a-mono">
                            {event.entityType}
                            {event.entityId ? `:${event.entityId.slice(0, 8)}` : ""}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2 pr-3 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        <p>{event.ip ?? "—"}</p>
                        {event.correlationId ? (
                          <p className="a-mono">corr {event.correlationId.slice(0, 8)}</p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {nextCursor ? (
            <div className="mt-3 flex justify-center">
              <AButton
                variant="secondary"
                size="sm"
                disabled={loadingMore}
                onClick={() => void load(nextCursor)}
              >
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                {loadingMore ? "Chargement…" : "Charger la suite"}
              </AButton>
            </div>
          ) : null}
        </CcSection>

        <CcSection
          title="Intégrité de la chaîne"
          caption="Vérifie séquence, liens de hachage et checkpoints signés pour une société."
          actions={
            <div className="flex flex-wrap items-end gap-2">
              <select
                className="h-8 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-xs)] text-a-fg"
                value={integrityCompanyId}
                onChange={(e) => {
                  setIntegrityCompanyId(e.target.value);
                  setIntegrity(null);
                  setIntegrityError(null);
                }}
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.legalName} ({c.code})
                  </option>
                ))}
              </select>
              <AButton size="sm" disabled={!integrityCompanyId || integrityBusy} onClick={() => void onIntegrity()}>
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                {integrityBusy ? "Vérification…" : "Vérifier"}
              </AButton>
            </div>
          }
        >
          {integrityError ? (
            <p className="rounded-[var(--a-radius-md)] border border-a-danger/40 bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {integrityError}
            </p>
          ) : !integrity ? (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Choisissez une société puis lancez la vérification.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <ABadge tone={integrity.report.ok ? "success" : "danger"}>
                  {integrity.report.ok ? "chaîne intègre" : "anomalies détectées"}
                </ABadge>
                <ABadge tone={integrity.status.enabled ? "accent" : "neutral"}>
                  chaîne {integrity.status.enabled ? "active" : "non initialisée"}
                </ABadge>
                <ABadge tone="neutral">{integrity.company.legalName}</ABadge>
                <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  vérifié {formatSaTimestamp(integrity.report.verifiedAt)}
                </span>
              </div>
              <div className="grid gap-3 text-[length:var(--a-text-xs)] text-a-fg-muted sm:grid-cols-2 xl:grid-cols-4">
                <p>
                  Événements chaînés : <span className="a-mono text-a-fg">{integrity.report.events}</span>
                </p>
                <p>
                  Hérités (non chaînés) :{" "}
                  <span className="a-mono text-a-fg">{integrity.report.legacyEvents}</span>
                </p>
                <p>
                  Séquences : <span className="a-mono text-a-fg">{integrity.report.firstSeq ?? "—"}</span> →{" "}
                  <span className="a-mono text-a-fg">{integrity.report.lastSeq ?? "—"}</span>
                </p>
                <p>
                  Checkpoints :{" "}
                  <span className="a-mono text-a-fg">{integrity.status.checkpoints}</span>
                  {integrity.status.lastCheckpointAt
                    ? ` (dernier ${formatSaTimestamp(integrity.status.lastCheckpointAt)})`
                    : ""}
                </p>
                <p className="sm:col-span-2">
                  Tête de chaîne :{" "}
                  <span className="a-mono text-a-fg">
                    {integrity.status.headHash ? `${integrity.status.headHash.slice(0, 16)}…` : "—"}
                  </span>
                </p>
                <p className="sm:col-span-2">
                  Preuves de fichiers : {integrity.report.files.verified}/{integrity.report.files.total} vérifiées
                  {integrity.report.files.failed > 0 ? ` · ${integrity.report.files.failed} en échec` : ""}
                </p>
              </div>
              {integrity.report.issues.length > 0 ? (
                <ul className="space-y-1.5">
                  {integrity.report.issues.map((issue, i) => (
                    <li
                      key={`${issue.seq}-${i}`}
                      className="rounded-[var(--a-radius-sm)] border border-a-danger/40 bg-a-danger-soft px-2.5 py-1.5 text-[length:var(--a-text-xs)] text-a-danger-fg"
                    >
                      <span className="a-mono">seq {issue.seq}</span> · {issue.kind} — {issue.detail}
                    </li>
                  ))}
                </ul>
              ) : integrity.report.checkpoints.length > 0 ? (
                <ul className="space-y-1">
                  {integrity.report.checkpoints.slice(-3).map((cp) => (
                    <li
                      key={cp.id}
                      className="flex items-center justify-between gap-2 rounded-[var(--a-radius-sm)] border border-a-border-subtle px-2.5 py-1.5 text-[length:var(--a-text-xs)]"
                    >
                      <span className="a-mono text-a-fg-muted">
                        checkpoint seq {cp.seq} · {cp.hash.slice(0, 12)}…
                      </span>
                      <span className="flex items-center gap-1.5">
                        <ABadge tone={cp.signed ? "accent" : "neutral"}>
                          {cp.signed ? "signé" : "non signé"}
                        </ABadge>
                        <ABadge tone={cp.ok ? "success" : "danger"}>{cp.ok ? "ok" : "écart"}</ABadge>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}
        </CcSection>
      </div>
    </>
  );
}
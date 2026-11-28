"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Globe2,
  Lock,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  Unlock,
  Users,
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
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  ATabs,
} from "@/components/a";
import { CcSection, CcStat } from "@/components/super-admin/cc-widgets";
import {
  fetchSaSessions,
  formatRemaining,
  formatSaAgent,
  formatSaDateTime,
  revokeSaSession,
  setSaCompanyStatus,
  type SaSession,
} from "@/lib/super-admin-access";
import { fetchSaCompanies, type SaCompany } from "@/lib/super-admin-modules";

const REALM_FILTERS = [
  { id: "all", label: "Toutes" },
  { id: "SUPER_ADMIN", label: "Super Admin" },
  { id: "BUSINESS", label: "Personnel" },
  { id: "CUSTOMER_PORTAL", label: "Portail client" },
  { id: "EMPLOYEE_PORTAL", label: "Portail employé" },
] as const;

const REALM_TONE: Record<string, "accent" | "success" | "warning" | "neutral"> = {
  SUPER_ADMIN: "accent",
  BUSINESS: "success",
  CUSTOMER_PORTAL: "warning",
  EMPLOYEE_PORTAL: "neutral",
};

export default function SuperAdminAccessPage() {
  const [sessions, setSessions] = useState<SaSession[] | null>(null);
  const [companies, setCompanies] = useState<SaCompany[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof REALM_FILTERS)[number]["id"]>("all");
  const [stepUpCode, setStepUpCode] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<SaSession | null>(null);
  const [lockTarget, setLockTarget] = useState<SaCompany | null>(null);

  const reload = useCallback(async () => {
    setLoadError(null);
    const [sessionsRes, companiesRes] = await Promise.all([
      fetchSaSessions(),
      fetchSaCompanies(),
    ]);
    if (!sessionsRes.ok) {
      setLoadError(sessionsRes.message);
      return;
    }
    setSessions(sessionsRes.data.items);
    if (companiesRes.ok) setCompanies(companiesRes.data.items);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const visible = useMemo(() => {
    const list = sessions ?? [];
    return filter === "all" ? list : list.filter((item) => item.realm === filter);
  }, [sessions, filter]);

  const counts = useMemo(() => {
    const list = sessions ?? [];
    const byRealm = (realm: string) => list.filter((s) => s.realm === realm).length;
    return {
      total: list.length,
      superAdmin: byRealm("SUPER_ADMIN"),
      business: byRealm("BUSINESS"),
      portals: byRealm("CUSTOMER_PORTAL") + byRealm("EMPLOYEE_PORTAL"),
    };
  }, [sessions]);

  async function onRevokeSession(id: string) {
    if (busyId) return;
    setBusyId(id);
    setFeedback(null);
    setActionError(null);
    const res = await revokeSaSession(id, stepUpCode.trim() || undefined);
    if (!res.ok) setActionError(res.message);
    else {
      setFeedback("Session révoquée — l’utilisateur devra se reconnecter.");
      await reload();
    }
    setBusyId(null);
  }

  async function onToggleCompany(company: SaCompany) {
    if (busyId) return;
    setBusyId(company.id);
    setFeedback(null);
    setActionError(null);
    const next = company.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const res = await setSaCompanyStatus(
      company.id,
      next,
      stepUpCode.trim() || undefined,
    );
    if (!res.ok) setActionError(res.message);
    else {
      setFeedback(
        next === "SUSPENDED"
          ? `${company.legalName} verrouillée — accès suspendu.`
          : `${company.legalName} réactivée.`,
      );
      const companiesRes = await fetchSaCompanies();
      if (companiesRes.ok) setCompanies(companiesRes.data.items);
    }
    setBusyId(null);
  }

  if (loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Sessions & accès" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState message={loadError} retryable onRetry={() => void reload()} />
        </div>
      </>
    );
  }

  return (
    <>
      <AScreenHeader
        kicker="Control Center · Accès distant"
        title="Sessions & accès"
        description="Toutes les sessions actives (Super Admin, personnel, portails) et le verrouillage des sociétés. Une révocation coupe l’accès immédiatement."
        primary={
          <AButton variant="secondary" size="sm" onClick={() => void reload()}>
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Rafraîchir
          </AButton>
        }
        status={<ABadge tone="neutral">{stepUpCode ? "TOTP saisi" : "TOTP requis en prod"}</ABadge>}
      />

      <div className="space-y-[var(--a-space-6)] p-[var(--a-space-6)]">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <CcStat
            label="Sessions actives"
            value={sessions == null ? "—" : String(counts.total)}
            hint="Tous realms confondus"
            tone="accent"
            icon={MonitorSmartphone}
          />
          <CcStat
            label="Super Admin"
            value={sessions == null ? "—" : String(counts.superAdmin)}
            hint="Accès Control Center"
            tone="warning"
            icon={ShieldCheck}
          />
          <CcStat
            label="Personnel"
            value={sessions == null ? "—" : String(counts.business)}
            hint="Sessions ERP internes"
            tone="success"
            icon={Users}
          />
          <CcStat
            label="Portails"
            value={sessions == null ? "—" : String(counts.portals)}
            hint="Clients & employés"
            tone="neutral"
            icon={Globe2}
          />
        </div>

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
          title="Sessions actives"
          caption={
            sessions == null
              ? "Chargement des sessions…"
              : `${visible.length} session(s) affichée(s) sur ${sessions.length}.`
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <AInput
                value={stepUpCode}
                onChange={(e) => setStepUpCode(e.target.value)}
                placeholder="TOTP"
                inputMode="numeric"
                autoComplete="one-time-code"
                className="a-mono h-8 w-[110px] text-[length:var(--a-text-xs)]"
              />
              <ATabs
                items={REALM_FILTERS}
                value={filter}
                onValueChange={(id) => setFilter(id as typeof filter)}
                ariaLabel="Filtrer les sessions"
              />
            </div>
          }
          bodyClassName="p-0"
        >
          {sessions == null ? (
            <div className="p-[var(--a-space-4)]">
              <ASkeleton className="h-40 w-full" />
            </div>
          ) : visible.length === 0 ? (
            <div className="p-[var(--a-space-4)]">
              <AEmptyState
                title="Aucune session"
                description="Aucune session active pour ce realm. Les sessions expirent automatiquement."
              />
            </div>
          ) : (
            <ASoftTable>
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>Utilisateur</ASoftTh>
                  <ASoftTh>Realm</ASoftTh>
                  <ASoftTh>Appareil / IP</ASoftTh>
                  <ASoftTh>Ouverte</ASoftTh>
                  <ASoftTh>Expire dans</ASoftTh>
                  <ASoftTh className="text-right">Action</ASoftTh>
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {visible.map((session) => (
                  <ASoftTr key={session.id}>
                    <ASoftTd>
                      <span className="block text-a-fg">{session.user.displayName}</span>
                      <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        {session.user.email}
                      </span>
                    </ASoftTd>
                    <ASoftTd>
                      <span className="flex items-center gap-1.5">
                        <ABadge tone={REALM_TONE[session.realm] ?? "neutral"}>
                          {session.realmLabel}
                        </ABadge>
                        {session.isCurrent ? (
                          <ABadge tone="accent">Vous</ABadge>
                        ) : null}
                      </span>
                    </ASoftTd>
                    <ASoftTd>
                      <span className="block text-a-fg-muted">
                        {formatSaAgent(session.userAgent)}
                      </span>
                      <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        {session.ip ?? "—"}
                      </span>
                    </ASoftTd>
                    <ASoftTd>
                      <span className="text-a-fg-muted">
                        {formatSaDateTime(session.createdAt)}
                      </span>
                    </ASoftTd>
                    <ASoftTd>
                      <span className="a-mono a-tabular text-a-fg-muted">
                        {formatRemaining(session.expiresAt)}
                      </span>
                    </ASoftTd>
                    <ASoftTd className="text-right">
                      <AButton
                        size="sm"
                        variant="danger"
                        disabled={session.isCurrent || busyId === session.id}
                        onClick={() => setRevokeTarget(session)}
                      >
                        <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Révoquer
                      </AButton>
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )}
        </CcSection>

        <CcSection
          title="Sociétés"
          caption="Verrouiller une société suspend son accès côté ERP. La réactivation est immédiate."
        >
          {companies == null ? (
            <ASkeleton className="h-32 w-full" />
          ) : companies.length === 0 ? (
            <AEmptyState title="Aucune société" description="Aucune société enregistrée." />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {companies.map((company) => {
                const active = company.status === "ACTIVE";
                return (
                  <article
                    key={company.id}
                    className="flex items-start justify-between gap-3 rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 p-3"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[length:var(--a-text-sm)] font-medium text-a-fg">
                        <Building2 className="h-3.5 w-3.5 text-a-fg-subtle" strokeWidth={1.75} />
                        {company.legalName}
                      </p>
                      <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        {company.code} · {company.country} · {company.currency}
                      </p>
                      <div className="mt-1.5">
                        <ABadge tone={active ? "success" : "danger"}>
                          {active ? "Active" : "Verrouillée"}
                        </ABadge>
                      </div>
                    </div>
                    {active ? (
                      <AButton
                        size="sm"
                        variant="danger"
                        disabled={busyId === company.id}
                        onClick={() => setLockTarget(company)}
                      >
                        <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Verrouiller
                      </AButton>
                    ) : (
                      <AButton
                        size="sm"
                        variant="secondary"
                        disabled={busyId === company.id}
                        onClick={() => void onToggleCompany(company)}
                      >
                        <Unlock className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Réactiver
                      </AButton>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </CcSection>
      </div>

      <AConfirmDialog
        open={revokeTarget != null}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
        risk="destroy"
        title="Révoquer la session"
        consequence={
          revokeTarget
            ? `${revokeTarget.user.displayName} (${revokeTarget.user.email}) sera déconnecté immédiatement de ${revokeTarget.realmLabel}.`
            : ""
        }
        confirmLabel="Révoquer"
        onConfirm={async () => {
          if (revokeTarget) await onRevokeSession(revokeTarget.id);
          setRevokeTarget(null);
        }}
      />

      <AConfirmDialog
        open={lockTarget != null}
        onOpenChange={(open) => {
          if (!open) setLockTarget(null);
        }}
        risk="destroy"
        title="Verrouiller la société"
        consequence={
          lockTarget
            ? `Les utilisateurs de ${lockTarget.legalName} perdent l’accès à l’ERP jusqu’à réactivation. Les données restent intactes.`
            : ""
        }
        confirmPhrase="VERROUILLER"
        confirmLabel="Verrouiller"
        onConfirm={async () => {
          if (lockTarget) await onToggleCompany(lockTarget);
          setLockTarget(null);
        }}
      />
    </>
  );
}
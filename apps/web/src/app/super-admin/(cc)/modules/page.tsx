"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  LayoutGrid,
  RefreshCw,
  ShieldOff,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AConfirmDialog,
  AEmptyState,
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
import { CcSection, CcStat, type CcTone } from "@/components/super-admin/cc-widgets";
import {
  disableSaCompanyModule,
  enableSaCompanyModule,
  fetchSaCompanies,
  fetchSaCompanyModules,
  type SaCompany,
  type SaCompanyModule,
  type SaModuleHealth,
  type SaModuleLifecycle,
} from "@/lib/super-admin-modules";

const HEALTH_LABEL: Record<SaModuleHealth, string> = {
  INACTIVE: "Inactif",
  READY: "Prêt",
  DEGRADED: "Dégradé",
  BLOCKED: "Bloqué",
  ERROR: "Erreur",
};

const HEALTH_TONE: Record<SaModuleHealth, CcTone> = {
  INACTIVE: "neutral",
  READY: "success",
  DEGRADED: "warning",
  BLOCKED: "danger",
  ERROR: "danger",
};

const LIFECYCLE_LABEL: Record<SaModuleLifecycle, string> = {
  DISCOVERED: "Découvert",
  VALIDATING: "Validation",
  REGISTERED: "Enregistré",
  READY: "Prêt",
  DEGRADED: "Dégradé",
  ERROR: "Erreur",
};

const FILTERS = [
  { id: "all", label: "Tous" },
  { id: "enabled", label: "Activés" },
  { id: "disabled", label: "Désactivés" },
  { id: "attention", label: "Attention" },
] as const;

function isAttention(mod: SaCompanyModule): boolean {
  return (
    mod.health === "DEGRADED" || mod.health === "BLOCKED" || mod.health === "ERROR"
  );
}

export default function SuperAdminModulesPage() {
  const [companies, setCompanies] = useState<SaCompany[] | null>(null);
  const [companyId, setCompanyId] = useState("");
  const [modules, setModules] = useState<SaCompanyModule[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [moduleError, setModuleError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ key: string; message: string } | null>(
    null,
  );
  const [actionKey, setActionKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [disableTarget, setDisableTarget] = useState<SaCompanyModule | null>(null);
  const [forceTarget, setForceTarget] = useState<SaCompanyModule | null>(null);

  const loadCompanies = useCallback(async () => {
    setLoadError(null);
    const res = await fetchSaCompanies();
    if (!res.ok) {
      setLoadError(res.message);
      return;
    }
    setCompanies(res.data.items);
    setCompanyId((current) =>
      current && res.data.items.some((c) => c.id === current)
        ? current
        : (res.data.items[0]?.id ?? ""),
    );
  }, []);

  const loadModules = useCallback(async (id: string) => {
    setModuleError(null);
    setModules(null);
    const res = await fetchSaCompanyModules(id);
    if (!res.ok) {
      setModuleError(res.message);
      setModules([]);
      return;
    }
    setModules(res.data.modules);
  }, []);

  useEffect(() => {
    void loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    if (companyId) void loadModules(companyId);
  }, [companyId, loadModules]);

  const company = useMemo(
    () => companies?.find((c) => c.id === companyId) ?? null,
    [companies, companyId],
  );

  const counts = useMemo(() => {
    const list = modules ?? [];
    return {
      enabled: list.filter((m) => m.status === "ENABLED").length,
      disabled: list.filter((m) => m.status === "DISABLED").length,
      attention: list.filter((m) => m.status === "ENABLED" && isAttention(m)).length,
      missingDeps: list.filter(
        (m) => m.status === "ENABLED" && m.missingRequiredDependencies.length > 0,
      ).length,
    };
  }, [modules]);

  const visible = useMemo(() => {
    const list = modules ?? [];
    if (filter === "enabled") return list.filter((m) => m.status === "ENABLED");
    if (filter === "disabled") return list.filter((m) => m.status === "DISABLED");
    if (filter === "attention") return list.filter(isAttention);
    return list;
  }, [modules, filter]);

  async function onEnable(mod: SaCompanyModule) {
    if (!companyId || actionKey) return;
    setActionKey(mod.key);
    setRowError(null);
    setFeedback(null);
    const res = await enableSaCompanyModule(companyId, mod.key);
    if (!res.ok) {
      setRowError({ key: mod.key, message: res.message });
    } else {
      setFeedback(`${mod.name} activé${res.data.changed ? "" : " (déjà actif)"}.`);
      await loadModules(companyId);
    }
    setActionKey(null);
  }

  async function onDisable(force: boolean) {
    if (!companyId || actionKey || !disableTarget) return;
    const mod = disableTarget;
    setActionKey(mod.key);
    setRowError(null);
    setFeedback(null);
    const res = await disableSaCompanyModule(companyId, mod.key, force);
    if (!res.ok) {
      setRowError({ key: mod.key, message: res.message });
      if (!force && res.status === 409) setForceTarget(mod);
    } else {
      setFeedback(`${mod.name} désactivé.`);
      await loadModules(companyId);
    }
    setActionKey(null);
  }

  if (loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Modules" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState
            message={loadError}
            retryable
            onRetry={() => void loadCompanies()}
          />
        </div>
      </>
    );
  }

  if (!companies) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Modules" />
        <div className="space-y-4 p-[var(--a-space-6)]">
          <ASkeleton className="h-16 w-full" />
          <ASkeleton className="h-64 w-full" />
        </div>
      </>
    );
  }

  return (
    <>
      <AScreenHeader
        kicker="Control Center · Instance"
        title="Modules"
        description="Activation module par module, par société. Les dépendances requises doivent être actives avant une activation."
        status={
          company ? (
            <ABadge tone={company.status === "ACTIVE" ? "success" : "warning"}>
              {company.legalName} · {company.code}
            </ABadge>
          ) : undefined
        }
        primary={
          <AButton
            variant="secondary"
            size="sm"
            disabled={!companyId}
            onClick={() => void loadModules(companyId)}
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Rafraîchir
          </AButton>
        }
      />

      <div className="space-y-[var(--a-space-6)] p-[var(--a-space-6)]">
        <section className="a-card flex flex-wrap items-end gap-4 p-[var(--a-space-4)]">
          <label className="flex min-w-[260px] flex-1 flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Société
            </span>
            <select
              className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.legalName} ({c.code})
                </option>
              ))}
            </select>
          </label>
          {company ? (
            <div className="flex flex-wrap items-center gap-2 pb-1.5">
              <ABadge tone="neutral">{company.country}</ABadge>
              <ABadge tone="neutral">{company.currency}</ABadge>
              <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                {company.id}
              </span>
            </div>
          ) : null}
        </section>

        {feedback ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-success/40 bg-a-success-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-success-fg">
            {feedback}
          </p>
        ) : null}
        {moduleError ? (
          <p className="rounded-[var(--a-radius-md)] border border-a-danger/40 bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {moduleError}
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <CcStat
            label="Activés"
            value={modules == null ? "—" : String(counts.enabled)}
            hint="Modules ENABLED pour la société"
            tone="success"
            icon={CheckCircle2}
          />
          <CcStat
            label="Désactivés"
            value={modules == null ? "—" : String(counts.disabled)}
            hint="Modules DISABLED"
            tone="neutral"
            icon={LayoutGrid}
          />
          <CcStat
            label="Attention"
            value={modules == null ? "—" : String(counts.attention)}
            hint="Dégradés / bloqués / erreur"
            tone={counts.attention > 0 ? "warning" : "success"}
            icon={AlertTriangle}
          />
          <CcStat
            label="Dépendances manquantes"
            value={modules == null ? "—" : String(counts.missingDeps)}
            hint="Modules actifs avec dépendance absente"
            tone={counts.missingDeps > 0 ? "danger" : "success"}
            icon={Boxes}
          />
        </div>

        <CcSection
          title="Catalogue"
          caption={
            modules == null
              ? "Chargement du catalogue…"
              : `${visible.length} module(s) affiché(s) sur ${modules.length}.`
          }
          actions={
            <ATabs
              items={FILTERS}
              value={filter}
              onValueChange={(id) => setFilter(id as typeof filter)}
              ariaLabel="Filtrer les modules"
            />
          }
          bodyClassName="p-0"
        >
          {modules == null ? (
            <div className="p-[var(--a-space-4)]">
              <ASkeleton className="h-48 w-full" />
            </div>
          ) : visible.length === 0 ? (
            <div className="p-[var(--a-space-4)]">
              <AEmptyState
                title="Aucun module"
                description="Aucun module ne correspond à ce filtre pour la société sélectionnée."
              />
            </div>
          ) : (
            <ASoftTable>
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>Module</ASoftTh>
                  <ASoftTh>Statut</ASoftTh>
                  <ASoftTh>Cycle</ASoftTh>
                  <ASoftTh>Santé</ASoftTh>
                  <ASoftTh>Dépendances manquantes</ASoftTh>
                  <ASoftTh className="text-right">Action</ASoftTh>
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {visible.map((mod) => {
                  const busyRow = actionKey === mod.key;
                  const rowErr = rowError?.key === mod.key ? rowError.message : null;
                  return [
                    <ASoftTr key={mod.key}>
                      <ASoftTd>
                        <span className="block text-a-fg">{mod.name}</span>
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          {mod.key}
                        </span>
                      </ASoftTd>
                      <ASoftTd>
                        <ABadge
                          tone={mod.status === "ENABLED" ? "accent" : "neutral"}
                        >
                          {mod.status}
                        </ABadge>
                      </ASoftTd>
                      <ASoftTd>
                        <span
                          className={
                            mod.lifecycle === "READY"
                              ? "text-a-success"
                              : mod.lifecycle === "DEGRADED"
                                ? "text-a-warning"
                                : mod.lifecycle === "ERROR"
                                  ? "text-a-danger"
                                  : "text-a-fg-muted"
                          }
                        >
                          {LIFECYCLE_LABEL[mod.lifecycle] ?? mod.lifecycle}
                        </span>
                      </ASoftTd>
                      <ASoftTd>
                        <ABadge tone={HEALTH_TONE[mod.health]}>
                          {HEALTH_LABEL[mod.health] ?? mod.health}
                        </ABadge>
                      </ASoftTd>
                      <ASoftTd>
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {mod.missingRequiredDependencies.length > 0
                            ? mod.missingRequiredDependencies.join(", ")
                            : "—"}
                        </span>
                      </ASoftTd>
                      <ASoftTd className="text-right">
                        {mod.status === "ENABLED" ? (
                          <AButton
                            size="sm"
                            variant="danger"
                            disabled={busyRow}
                            onClick={() => setDisableTarget(mod)}
                          >
                            Désactiver
                          </AButton>
                        ) : (
                          <AButton
                            size="sm"
                            variant="secondary"
                            disabled={busyRow}
                            onClick={() => void onEnable(mod)}
                          >
                            Activer
                          </AButton>
                        )}
                      </ASoftTd>
                    </ASoftTr>,
                    rowErr ? (
                      <ASoftTr key={`${mod.key}-error`}>
                        <ASoftTd className="text-a-danger" colSpan={6}>
                          {rowErr}
                        </ASoftTd>
                      </ASoftTr>
                    ) : null,
                  ];
                })}
              </tbody>
            </ASoftTable>
          )}
        </CcSection>

        <p className="flex items-center gap-2 text-[length:var(--a-text-xs)] text-a-fg-subtle">
          <ShieldOff className="h-3.5 w-3.5" strokeWidth={1.75} />
          La désactivation peut être refusée si d’autres modules actifs en dépendent ;
          vous pouvez alors forcer après confirmation.
        </p>
      </div>

      <AConfirmDialog
        open={disableTarget != null}
        onOpenChange={(open) => {
          if (!open) setDisableTarget(null);
        }}
        risk="generic"
        title="Désactiver ce module"
        consequence={
          disableTarget
            ? `${disableTarget.name} sera retiré de la société ${company?.legalName ?? ""}. Les routes du module répondront 403 (MOD.DISABLED).`
            : ""
        }
        confirmLabel="Désactiver"
        onConfirm={async () => {
          await onDisable(false);
          setDisableTarget(null);
        }}
      />

      <AConfirmDialog
        open={forceTarget != null}
        onOpenChange={(open) => {
          if (!open) setForceTarget(null);
        }}
        risk="destroy"
        title="Forcer la désactivation"
        consequence={
          forceTarget
            ? `Des modules actifs dépendent de ${forceTarget.name}. Forcer casse ces dépendances jusqu’à réactivation.`
            : ""
        }
        confirmPhrase="DÉSACTIVER"
        confirmLabel="Forcer"
        onConfirm={async () => {
          await onDisable(true);
          setForceTarget(null);
        }}
      />
    </>
  );
}

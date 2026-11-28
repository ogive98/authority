"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  RefreshCw,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Zap,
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
import { CcSection, CcStat } from "@/components/super-admin/cc-widgets";
import { fetchSaCompanies, type SaCompany } from "@/lib/super-admin-modules";
import {
  createSaRule,
  deleteSaRule,
  fetchSaRules,
  setSaRuleEnabled,
  summarizeActions,
  THUNDER_QUEUE_OPTIONS,
  type SaRule,
  type SaRuleAction,
} from "@/lib/super-admin-rules";

type ActionType = "enqueue_job" | "notify";

export default function SuperAdminRulesPage() {
  const [companies, setCompanies] = useState<SaCompany[] | null>(null);
  const [companyFilter, setCompanyFilter] = useState("");
  const [rules, setRules] = useState<SaRule[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [moduleKey, setModuleKey] = useState("");
  const [eventPattern, setEventPattern] = useState("");
  const [priority, setPriority] = useState("100");
  const [targetCompanyId, setTargetCompanyId] = useState("");
  const [actionType, setActionType] = useState<ActionType>("enqueue_job");
  const [jobType, setJobType] = useState("");
  const [queue, setQueue] = useState<string>("ops");
  const [templateId, setTemplateId] = useState("");
  const [channel, setChannel] = useState<"ui" | "email">("ui");
  const [conditionsText, setConditionsText] = useState("{}");
  const [formError, setFormError] = useState<string | null>(null);

  const loadRules = useCallback(async (filter: string) => {
    setRules(null);
    const res = await fetchSaRules(filter || undefined);
    if (!res.ok) {
      setLoadError(res.message);
      return;
    }
    setRules(res.data);
  }, []);

  const loadCompanies = useCallback(async () => {
    const res = await fetchSaCompanies();
    if (!res.ok) {
      setLoadError(res.message);
      return;
    }
    setCompanies(res.data.items);
  }, []);

  useEffect(() => {
    void loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    void loadRules(companyFilter);
  }, [companyFilter, loadRules]);

  const companyById = useMemo(
    () => new Map((companies ?? []).map((c) => [c.id, c])),
    [companies],
  );

  const counts = useMemo(() => {
    const items = rules ?? [];
    const modules = new Set(items.map((r) => r.moduleKey));
    return {
      total: items.length,
      enabled: items.filter((r) => r.enabled).length,
      modules: modules.size,
    };
  }, [rules]);

  function resetForm() {
    setName("");
    setModuleKey("");
    setEventPattern("");
    setPriority("100");
    setTargetCompanyId("");
    setActionType("enqueue_job");
    setJobType("");
    setQueue("ops");
    setTemplateId("");
    setChannel("ui");
    setConditionsText("{}");
    setFormError(null);
  }

  async function onCreate() {
    if (submitting) return;
    setFormError(null);

    let conditions: Record<string, unknown>;
    try {
      const parsed = JSON.parse(conditionsText);
      if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
        setFormError("Conditions : objet JSON attendu (ex. {}).");
        return;
      }
      conditions = parsed as Record<string, unknown>;
    } catch {
      setFormError("Conditions : JSON invalide.");
      return;
    }

    let action: SaRuleAction;
    if (actionType === "enqueue_job") {
      if (!jobType.trim()) {
        setFormError("Type de job requis.");
        return;
      }
      action = { type: "enqueue_job", jobType: jobType.trim(), queue };
    } else {
      if (!templateId.trim()) {
        setFormError("Identifiant de modèle requis.");
        return;
      }
      action = { type: "notify", templateId: templateId.trim(), channel };
    }

    setSubmitting(true);
    const res = await createSaRule({
      companyId: targetCompanyId || null,
      moduleKey: moduleKey.trim(),
      name: name.trim(),
      priority: Number(priority) || 100,
      eventPattern: eventPattern.trim(),
      conditions,
      actions: [action],
    });
    if (!res.ok) setFormError(res.message);
    else {
      setFeedback(`Règle « ${res.data.name} » créée.`);
      resetForm();
      setFormOpen(false);
      await loadRules(companyFilter);
    }
    setSubmitting(false);
  }

  async function onToggle(rule: SaRule) {
    if (busyId) return;
    setBusyId(rule.id);
    setFeedback(null);
    setActionError(null);
    const res = await setSaRuleEnabled(rule.id, !rule.enabled);
    if (!res.ok) setActionError(res.message);
    else {
      setFeedback(`Règle « ${rule.name} » ${res.data.enabled ? "activée" : "désactivée"}.`);
      await loadRules(companyFilter);
    }
    setBusyId(null);
  }

  async function onDelete(id: string) {
    if (busyId) return;
    setBusyId(id);
    setFeedback(null);
    setActionError(null);
    const res = await deleteSaRule(id);
    if (!res.ok) setActionError(res.message);
    else {
      setFeedback("Règle supprimée.");
      await loadRules(companyFilter);
    }
    setBusyId(null);
  }

  if (loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Règles" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState message={loadError} retryable onRetry={() => void loadRules(companyFilter)} />
        </div>
      </>
    );
  }

  if (!companies || !rules) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Règles" />
        <div className="p-[var(--a-space-6)]">
          <ASkeleton className="h-56 w-full" />
        </div>
      </>
    );
  }

  return (
    <>
      <AScreenHeader
        kicker="Control Center · Thunder"
        title="Règles"
        description="Moteur d’automatisation Thunder : motifs d’événements, conditions JSON et actions (job ou notification). Les règles globales s’appliquent à toutes les sociétés."
        primary={
          <AButton variant="secondary" size="sm" onClick={() => void loadRules(companyFilter)}>
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Rafraîchir
          </AButton>
        }
      />

      <div className="space-y-[var(--a-space-6)] p-[var(--a-space-6)]">
        <section className="a-card flex flex-wrap items-end gap-4 p-[var(--a-space-4)]">
          <label className="flex min-w-[260px] flex-1 flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Société</span>
            <select
              className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
            >
              <option value="">Toutes (avec les règles globales)</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.legalName} ({c.code})
                </option>
              ))}
            </select>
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

        <div className="grid gap-4 sm:grid-cols-3">
          <CcStat label="Règles" value={String(counts.total)} hint="Vue et règles globales" tone="accent" icon={Zap} />
          <CcStat
            label="Actives"
            value={String(counts.enabled)}
            hint="Évaluées par le moteur"
            tone="success"
            icon={ToggleRight}
          />
          <CcStat
            label="Modules couverts"
            value={String(counts.modules)}
            hint="moduleKey distincts"
            tone="neutral"
            icon={Plus}
          />
        </div>

        <CcSection
          title="Nouvelle règle"
          caption="Création immédiate — conditions et actions validées côté serveur (whitelist, anti-cycle)."
          actions={
            <AButton size="sm" variant={formOpen ? "ghost" : "secondary"} onClick={() => setFormOpen((v) => !v)}>
              {formOpen ? "Fermer" : "Ouvrir le formulaire"}
            </AButton>
          }
        >
          {!formOpen ? (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Ouvrez le formulaire pour déclarer un motif d’événement et ses actions.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <label className="flex flex-col gap-1">
                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Nom</span>
                  <AInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Relance sauvegarde échouée" />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Module</span>
                  <AInput value={moduleKey} onChange={(e) => setModuleKey(e.target.value)} placeholder="backup" className="a-mono" />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Motif d’événement</span>
                  <AInput
                    value={eventPattern}
                    onChange={(e) => setEventPattern(e.target.value)}
                    placeholder="backup.failed.v1"
                    className="a-mono"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Priorité</span>
                  <AInput value={priority} onChange={(e) => setPriority(e.target.value)} inputMode="numeric" />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Société cible</span>
                  <select
                    className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
                    value={targetCompanyId}
                    onChange={(e) => setTargetCompanyId(e.target.value)}
                  >
                    <option value="">Globale (toutes sociétés)</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.legalName} ({c.code})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Action</span>
                  <select
                    className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
                    value={actionType}
                    onChange={(e) => setActionType(e.target.value as ActionType)}
                  >
                    <option value="enqueue_job">Enfiler un job</option>
                    <option value="notify">Notification</option>
                  </select>
                </label>
                {actionType === "enqueue_job" ? (
                  <>
                    <label className="flex flex-col gap-1">
                      <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Type de job</span>
                      <AInput value={jobType} onChange={(e) => setJobType(e.target.value)} placeholder="backup.run" className="a-mono" />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">File</span>
                      <select
                        className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
                        value={queue}
                        onChange={(e) => setQueue(e.target.value)}
                      >
                        {THUNDER_QUEUE_OPTIONS.map((q) => (
                          <option key={q} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                ) : (
                  <>
                    <label className="flex flex-col gap-1">
                      <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Modèle</span>
                      <AInput value={templateId} onChange={(e) => setTemplateId(e.target.value)} placeholder="backup-failed" className="a-mono" />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Canal</span>
                      <select
                        className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
                        value={channel}
                        onChange={(e) => setChannel(e.target.value as "ui" | "email")}
                      >
                        <option value="ui">Interface</option>
                        <option value="email">E-mail</option>
                      </select>
                    </label>
                  </>
                )}
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Conditions (JSON)</span>
                <textarea
                  className="a-mono min-h-[88px] rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 py-1.5 text-[length:var(--a-text-sm)] text-a-fg"
                  value={conditionsText}
                  onChange={(e) => setConditionsText(e.target.value)}
                  spellCheck={false}
                />
              </label>
              {formError ? (
                <p className="rounded-[var(--a-radius-sm)] border border-a-danger/40 bg-a-danger-soft px-2.5 py-1.5 text-[length:var(--a-text-sm)] text-a-danger-fg">
                  {formError}
                </p>
              ) : null}
              <div className="flex justify-end">
                <AButton size="sm" disabled={submitting} onClick={() => void onCreate()}>
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Créer la règle
                </AButton>
              </div>
            </div>
          )}
        </CcSection>

        <CcSection
          title="Règles"
          caption={`${counts.total} règle(s) — ${counts.enabled} active(s)`}
        >
          {rules.length === 0 ? (
            <AEmptyState
              title="Aucune règle"
              description="Aucun motif ne correspond à ce filtre. Les règles globales apparaissent aussi par société."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-[length:var(--a-text-sm)]">
                <thead>
                  <tr className="border-b border-a-border-subtle text-[length:var(--a-text-xs)] text-a-fg-muted">
                    <th className="py-2 pr-3 font-medium">Règle</th>
                    <th className="py-2 pr-3 font-medium">Société</th>
                    <th className="py-2 pr-3 font-medium">Événement</th>
                    <th className="py-2 pr-3 font-medium">Actions</th>
                    <th className="py-2 pr-3 font-medium">Priorité</th>
                    <th className="py-2 pr-3 font-medium">État</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.map((rule) => (
                    <tr key={rule.id} className="border-b border-a-border-subtle/60 align-top">
                      <td className="py-2.5 pr-3">
                        <p className="text-a-fg">{rule.name}</p>
                        <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          {rule.moduleKey}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {rule.companyId
                          ? `${companyById.get(rule.companyId)?.legalName ?? rule.companyId.slice(0, 8)} (${
                              companyById.get(rule.companyId)?.code ?? "—"
                            })`
                          : "Globale"}
                      </td>
                      <td className="a-mono py-2.5 pr-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {rule.eventPattern}
                      </td>
                      <td className="py-2.5 pr-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {summarizeActions(rule.actions)}
                      </td>
                      <td className="py-2.5 pr-3 text-a-fg-muted">{rule.priority}</td>
                      <td className="py-2.5 pr-3">
                        <ABadge tone={rule.enabled ? "success" : "neutral"}>
                          {rule.enabled ? "active" : "inactive"}
                        </ABadge>
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <AButton
                            size="sm"
                            variant="secondary"
                            disabled={busyId === rule.id}
                            onClick={() => void onToggle(rule)}
                          >
                            {rule.enabled ? (
                              <ToggleLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                            ) : (
                              <ToggleRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                            )}
                            {rule.enabled ? "Désactiver" : "Activer"}
                          </AButton>
                          <AButton
                            size="sm"
                            variant="danger"
                            disabled={busyId === rule.id}
                            onClick={() => setDeleteTarget(rule.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Supprimer
                          </AButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CcSection>
      </div>

      <AConfirmDialog
        open={deleteTarget != null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        risk="destroy"
        title="Supprimer cette règle"
        consequence="La règle sera retirée du moteur immédiatement. Les événements suivants ne déclencheront plus ses actions."
        confirmPhrase="SUPPRIMER"
        confirmLabel="Supprimer"
        onConfirm={async () => {
          if (deleteTarget) await onDelete(deleteTarget);
          setDeleteTarget(null);
        }}
      />
    </>
  );
}
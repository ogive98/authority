"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Flag,
  FlagOff,
  RefreshCw,
  ShieldOff,
  ToggleLeft,
  ToggleRight,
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
import {
  fetchSaFlags,
  setSaFlag,
  type SaFlagsPayload,
} from "@/lib/super-admin-flags";
import { fetchSaCompanies, type SaCompany } from "@/lib/super-admin-modules";

export default function SuperAdminFlagsPage() {
  const [companies, setCompanies] = useState<SaCompany[] | null>(null);
  const [companyId, setCompanyId] = useState("");
  const [payload, setPayload] = useState<SaFlagsPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stepUpCode, setStepUpCode] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [disableTarget, setDisableTarget] = useState<string | null>(null);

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

  const loadFlags = useCallback(async (id: string) => {
    setPayload(null);
    const res = await fetchSaFlags(id);
    if (!res.ok) {
      setLoadError(res.message);
      return;
    }
    setPayload(res.data);
  }, []);

  useEffect(() => {
    void loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    if (companyId) void loadFlags(companyId);
  }, [companyId, loadFlags]);

  const counts = useMemo(() => {
    const items = payload?.items ?? [];
    return {
      total: items.length,
      enabled: items.filter((f) => f.enabled).length,
      blocked: items.filter((f) => !f.moduleEnabled).length,
    };
  }, [payload]);

  async function onToggle(flagKey: string, enabled: boolean) {
    if (!companyId || busyKey) return;
    setBusyKey(flagKey);
    setFeedback(null);
    setActionError(null);
    const res = await setSaFlag({
      companyId,
      flagKey,
      enabled,
      stepUpCode: stepUpCode.trim() || undefined,
    });
    if (!res.ok) setActionError(res.message);
    else {
      setFeedback(`${flagKey} ${enabled ? "activé" : "désactivé"}.`);
      await loadFlags(companyId);
    }
    setBusyKey(null);
  }

  if (loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Flags" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState message={loadError} retryable onRetry={() => void loadCompanies()} />
        </div>
      </>
    );
  }

  if (!companies) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Flags" />
        <div className="p-[var(--a-space-6)]">
          <ASkeleton className="h-56 w-full" />
        </div>
      </>
    );
  }

  return (
    <>
      <AScreenHeader
        kicker="Control Center · Plateforme"
        title="Flags"
        description="Feature flags plateforme par société. Un flag reste inopérant tant que son module n’est pas activé — ce n’est pas le registry métier."
        status={<ABadge tone="neutral">{stepUpCode ? "TOTP saisi" : "TOTP requis en prod"}</ABadge>}
        primary={
          <AButton
            variant="secondary"
            size="sm"
            disabled={!companyId}
            onClick={() => void loadFlags(companyId)}
          >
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

        <div className="grid gap-4 sm:grid-cols-3">
          <CcStat
            label="Flags catalogue"
            value={payload ? String(counts.total) : "—"}
            hint="Clés plateforme connues"
            tone="accent"
            icon={Flag}
          />
          <CcStat
            label="Activés"
            value={payload ? String(counts.enabled) : "—"}
            hint="act_éf pour la société"
            tone="success"
            icon={ToggleRight}
          />
          <CcStat
            label="Modules désactivés"
            value={payload ? String(counts.blocked) : "—"}
            hint="Flag sans effet tant que le module est off"
            tone={counts.blocked > 0 ? "warning" : "neutral"}
            icon={ShieldOff}
          />
        </div>

        <CcSection
          title="Flags plateforme"
          caption={
            payload
              ? `${payload.company.legalName} · ${payload.company.code}`
              : "Chargement…"
          }
        >
          {!payload ? (
            <ASkeleton className="h-40 w-full" />
          ) : payload.items.length === 0 ? (
            <AEmptyState title="Aucun flag" description="Aucune clé plateforme au catalogue." />
          ) : (
            <div className="space-y-3">
              {payload.items.map((item) => {
                const busyRow = busyKey === item.key;
                return (
                  <article
                    key={item.key}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-[length:var(--a-text-sm)] font-medium text-a-fg">
                        {item.enabled ? (
                          <Flag className="h-3.5 w-3.5 text-a-success" strokeWidth={1.75} />
                        ) : (
                          <FlagOff className="h-3.5 w-3.5 text-a-fg-subtle" strokeWidth={1.75} />
                        )}
                        {item.label}
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          {item.key}
                        </span>
                      </p>
                      <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {item.description}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <ABadge tone={item.enabled ? "success" : "neutral"}>
                          {item.enabled ? "activé" : "désactivé"}
                        </ABadge>
                        <ABadge tone={item.moduleEnabled ? "accent" : "warning"}>
                          module {item.moduleKey} · {item.moduleEnabled ? "activé" : "désactivé"}
                        </ABadge>
                        {item.updatedAt ? (
                          <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                            maj {new Date(item.updatedAt).toLocaleString("fr-FR")}
                          </span>
                        ) : (
                          <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                            jamais posé
                          </span>
                        )}
                      </div>
                    </div>
                    {item.enabled ? (
                      <AButton
                        size="sm"
                        variant="danger"
                        disabled={busyRow}
                        onClick={() => setDisableTarget(item.key)}
                      >
                        <ToggleLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Désactiver
                      </AButton>
                    ) : (
                      <AButton
                        size="sm"
                        variant="secondary"
                        disabled={busyRow}
                        onClick={() => void onToggle(item.key, true)}
                      >
                        <ToggleRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Activer
                      </AButton>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </CcSection>

        {payload && payload.unknown.length > 0 ? (
          <CcSection
            title="Flags stockés hors catalogue"
            caption="Lignes mod_flag présentes en base sans définition plateforme — lecture seule ici."
          >
            <ul className="space-y-1.5">
              {payload.unknown.map((row) => (
                <li
                  key={row.key}
                  className="flex items-center justify-between gap-3 rounded-[var(--a-radius-sm)] border border-a-border-subtle px-2.5 py-1.5"
                >
                  <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {row.key}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <ABadge tone={row.moduleEnabled ? "accent" : "warning"}>
                      module {row.moduleKey}
                    </ABadge>
                    <ABadge tone={row.enabled ? "success" : "neutral"}>
                      {row.enabled ? "activé" : "désactivé"}
                    </ABadge>
                  </span>
                </li>
              ))}
            </ul>
          </CcSection>
        ) : null}
      </div>

      <AConfirmDialog
        open={disableTarget != null}
        onOpenChange={(open) => {
          if (!open) setDisableTarget(null);
        }}
        risk="generic"
        title="Désactiver ce flag"
        consequence={
          disableTarget
            ? `${disableTarget} passera à off pour ${payload?.company.legalName ?? "la société"}. Les routes gardées par ce flag répondront 403 (MOD.FLAG_OFF).`
            : ""
        }
        confirmLabel="Désactiver"
        onConfirm={async () => {
          if (disableTarget) await onToggle(disableTarget, false);
          setDisableTarget(null);
        }}
      />
    </>
  );
}
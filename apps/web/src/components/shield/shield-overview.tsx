"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  DatabaseBackup,
  Fingerprint,
  History,
  ScrollText,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AKpiCard,
  APageSection,
  ASkeleton,
} from "@/components/a";
import {
  fetchShieldDashboard,
  requestShieldScan,
  type ShieldDashboard,
  type ShieldFeature,
  type ShieldScanRow,
} from "@/lib/shield-api";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDate, formatIntlDateTime } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; data: ShieldDashboard }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

const FEATURE_ICONS: Record<ShieldFeature["key"], typeof ShieldCheck> = {
  backup: DatabaseBackup,
  audit: ScrollText,
  repair: Wrench,
  health: Activity,
  integrity: Fingerprint,
  recovery: History,
};

function when(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  return formatIntlDateTime(iso, locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

/** Compact date for KPI tiles — fits the tabular width without clipping. */
function whenDay(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  return formatIntlDate(iso, locale, {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function scanSummary(scan: ShieldScanRow | null, locale: string): string {
  if (!scan) return "Aucun scan exécuté";
  const result = scan.resultJson as
    | { status?: string; failingChecks?: string[] }
    | null;
  const failing = result?.failingChecks?.length ?? 0;
  return `${scan.status} · ${failing} contrôle(s) en alerte · ${when(scan.finishedAt ?? scan.createdAt, locale)}`;
}

export function ShieldOverview() {
  const locale = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const res = await fetchShieldDashboard();
    if (!res.data) {
      setState(
        res.status === 403
          ? { kind: "forbidden", message: res.message ?? "Accès refusé" }
          : { kind: "error", message: res.message ?? "API indisponible" },
      );
      return;
    }
    setState({ kind: "ok", data: res.data });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onScan() {
    setScanning(true);
    setScanMessage(null);
    const res = await requestShieldScan();
    setScanning(false);
    if (!res.data) {
      setScanMessage(
        res.status === 403
          ? "Permission shield.manage requise."
          : (res.message ?? "Scan indisponible (Thunder/Redis)."),
      );
      return;
    }
    const base = res.data.replayed
      ? `Scan déjà en file (${res.data.status}).`
      : `Scan programmé par Thunder Core (${res.data.status}).`;
    setScanMessage(
      res.data.status === "PENDING"
        ? `${base} Exécution par les workers Thunder — voir /shield/health s'il reste en attente.`
        : base,
    );
    await load();
  }

  if (state.kind === "loading") {
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <ASkeleton key={i} className="h-24" />
        ))}
      </div>
    );
  }

  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }

  if (state.kind === "error") {
    return (
      <AErrorState
        message={state.message}
        retryable
        onRetry={() => void load()}
      />
    );
  }

  const data = state.data;
  const lastBackup = data.backup.lastBackup;
  const keyCount =
    (data.keys.mfaEncryption === "configured" ? 1 : 0) +
    (data.keys.licenseSigning === "configured" ? 1 : 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
          <ShieldCheck className="h-4 w-4 text-a-accent" aria-hidden />
          <span>
            Module SHIELD v{data.module.version} — {data.module.phaseLabel}
          </span>
          <ABadge tone={data.status === "ok" ? "success" : "warning"}>
            {data.status === "ok" ? "Opérationnel" : "Attention"}
          </ABadge>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/shield/vault"
            className="inline-flex h-8 items-center rounded-[var(--a-radius-sm)] border border-a-surface-4 px-3 text-[length:var(--a-text-xs)] text-a-fg-muted hover:text-a-fg"
          >
            Coffre chiffré
          </Link>
          <Link
            href="/shield/keys"
            className="inline-flex h-8 items-center rounded-[var(--a-radius-sm)] border border-a-surface-4 px-3 text-[length:var(--a-text-xs)] text-a-fg-muted hover:text-a-fg"
          >
            Clés & sessions
          </Link>
          <Link
            href="/shield/audit"
            className="inline-flex h-8 items-center rounded-[var(--a-radius-sm)] border border-a-surface-4 px-3 text-[length:var(--a-text-xs)] text-a-fg-muted hover:text-a-fg"
          >
            Intégrité forensique
          </Link>
          <Link
            href="/shield/recovery"
            className="inline-flex h-8 items-center rounded-[var(--a-radius-sm)] border border-a-surface-4 px-3 text-[length:var(--a-text-xs)] text-a-fg-muted hover:text-a-fg"
          >
            Tests de récupération
          </Link>
          <Link
            href="/shield/open"
            className="inline-flex h-8 items-center rounded-[var(--a-radius-sm)] border border-a-surface-4 px-3 text-[length:var(--a-text-xs)] text-a-fg-muted hover:text-a-fg"
          >
            Ouvrir un .authvault
          </Link>
          <Link
            href="/shield/settings"
            className="inline-flex h-8 items-center rounded-[var(--a-radius-sm)] border border-a-surface-4 px-3 text-[length:var(--a-text-xs)] text-a-fg-muted hover:text-a-fg"
          >
            Paramètres
          </Link>
          <AButton
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void load()}
          >
            Actualiser
          </AButton>
          <AButton
            type="button"
            size="sm"
            onClick={() => void onScan()}
            disabled={scanning}
          >
            {scanning ? "Programmation…" : "Lancer un scan"}
          </AButton>
        </div>
      </div>
      {scanMessage ? (
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
          {scanMessage}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <AKpiCard
          label="Documents suivis"
          value={String(data.documents.tracked)}
          delta={`+${data.documents.addedLast7Days} / 7 j`}
        />
        <AKpiCard
          label="Dernière sauvegarde"
          value={lastBackup ? whenDay(lastBackup.createdAt, locale) : "Aucune"}
          delta={lastBackup ? lastBackup.status : "à créer"}
          deltaTone={lastBackup ? "neutral" : "warning"}
        />
        <AKpiCard
          label="Refus 24 h"
          value={String(data.access.refusedAttempts24h)}
          delta="journal"
        />
        <AKpiCard
          label="Alertes ouvertes"
          value={String(data.alerts.length)}
          delta={data.alerts.length > 0 ? "à traiter" : "aucune"}
          deltaTone={data.alerts.length > 0 ? "warning" : "success"}
        />
        <AKpiCard
          label="Clés présentes"
          value={`${keyCount}/2`}
          delta={`chiffrement: ${data.keys.documentEncryption}`}
          deltaTone={keyCount === 2 ? "neutral" : "warning"}
        />
        <AKpiCard
          label="Intégrité journal"
          value={data.integrity.hashChain === "not_configured" ? "Phase 5" : "OK"}
          delta={`${data.integrity.verifiedBackups} backup(s) vérifié(s)`}
        />
      </div>

      <APageSection
        title="Modules SHIELD"
        description="Les écrans existants restent la source de vérité — SHIELD les agrège et les orchestre."
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {data.features.map((feature) => {
            const Icon = FEATURE_ICONS[feature.key];
            return (
              <Link
                key={feature.key}
                href={feature.href}
                className="a-card group flex flex-col gap-2 p-4 transition-colors hover:bg-a-surface-3/55"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[length:var(--a-text-sm)] font-medium text-a-fg">
                    <Icon className="h-4 w-4 text-a-accent" aria-hidden />
                    {feature.label}
                  </span>
                  <ABadge
                    tone={feature.status === "ok" ? "success" : "warning"}
                  >
                    {feature.status === "ok" ? "OK" : "Attention"}
                  </ABadge>
                </div>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {feature.description}
                </p>
                <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  {feature.metric}
                </p>
              </Link>
            );
          })}
        </div>
      </APageSection>

      <APageSection
        title="Alertes"
        description="Constats agrégés depuis Sauvegardes, Diagnostic et SHIELD."
      >
        {data.alerts.length === 0 ? (
          <AEmptyState
            title="Aucune alerte ouverte"
            description="Sauvegardes, diagnostic et scan SHIELD ne signalent rien."
          />
        ) : (
          <ul className="space-y-1.5">
            {data.alerts.map((alert) => (
              <li key={alert.id}>
                <Link
                  href={alert.href}
                  className="a-list-row flex items-center justify-between gap-3 rounded-[var(--a-radius-md)] px-3 py-2.5 hover:bg-a-surface-3/55"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ABadge
                      tone={
                        alert.severity === "critical"
                          ? "danger"
                          : alert.severity === "warning"
                            ? "warning"
                            : "info"
                      }
                    >
                      {alert.source}
                    </ABadge>
                    <span className="truncate text-[length:var(--a-text-sm)] text-a-fg">
                      {alert.message}
                    </span>
                  </span>
                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                    Ouvrir
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </APageSection>

      <div className="grid gap-4 lg:grid-cols-2">
        <APageSection
          title="Dernier scan orchestré"
          description="Exécuté par Thunder Core (job shield.health.scan.v1)."
          action={
            <Link
              href="/shield/health"
              className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
            >
              Voir la santé
            </Link>
          }
        >
          <div className="space-y-2 text-[length:var(--a-text-sm)]">
            <p className="text-a-fg">{scanSummary(data.lastScan, locale)}</p>
            {data.lastScan?.errorJson ? (
              <p className="a-mono text-[length:var(--a-text-xs)] text-a-danger">
                {JSON.stringify(data.lastScan.errorJson)}
              </p>
            ) : null}
            <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Dernière vérification du tableau de bord : {when(data.generatedAt, locale)}
            </p>
          </div>
        </APageSection>

        <APageSection title="Clés & intégrité">
          <dl className="grid grid-cols-1 gap-2 text-[length:var(--a-text-sm)] sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-a-fg-muted">Clé MFA</dt>
              <dd>
                <ABadge
                  tone={
                    data.keys.mfaEncryption === "configured"
                      ? "success"
                      : "warning"
                  }
                >
                  {data.keys.mfaEncryption}
                </ABadge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-a-fg-muted">Clé licence</dt>
              <dd>
                <ABadge
                  tone={
                    data.keys.licenseSigning === "configured"
                      ? "success"
                      : "warning"
                  }
                >
                  {data.keys.licenseSigning}
                </ABadge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-a-fg-muted">Chiffrement documents</dt>
              <dd className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                {data.keys.documentEncryption}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-a-fg-muted">Rotation clés</dt>
              <dd className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                {data.keys.keyRotation}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-a-fg-muted">Journal</dt>
              <dd className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                {data.integrity.journal}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-a-fg-muted">Chaîne de hachage</dt>
              <dd className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                {data.integrity.hashChain}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-[length:var(--a-text-xs)] text-a-fg-subtle">
            {data.integrity.note}
          </p>
        </APageSection>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, ShieldCheck } from "lucide-react";
import { ABadge, AErrorState, APageSection, ASkeleton } from "@/components/a";
import { ShieldProtectionPanel } from "./shield-protection-panel";
import {
  fetchShieldDashboard,
  fetchShieldKeyring,
  type ShieldDashboard,
  type ShieldKeyringStatus,
} from "@/lib/shield-api";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime } from "@/lib/i18n/format";

function when(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  return formatIntlDateTime(iso, locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export function ShieldSettingsPanel() {
  const locale = useIntlLocale();
  const [dashboard, setDashboard] = useState<ShieldDashboard | null>(null);
  const [keyring, setKeyring] = useState<ShieldKeyringStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    const [dashboardRes, keyringRes] = await Promise.all([
      fetchShieldDashboard(),
      fetchShieldKeyring(),
    ]);
    setLoading(false);
    if (!dashboardRes.data && !keyringRes.data) {
      setFailure(
        dashboardRes.status === 403
          ? (dashboardRes.message ?? "Accès refusé")
          : (dashboardRes.message ?? "Service SHIELD indisponible"),
      );
    }
    setDashboard(dashboardRes.data);
    setKeyring(keyringRes.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const schedule = dashboard?.backup.schedule ?? null;
  const keyringKeys = keyring?.keys ?? [];

  return (
    <div className="space-y-5">
      {failure ? (
        <AErrorState message={failure} retryable onRetry={() => void load()} />
      ) : null}

      <ShieldProtectionPanel />

      <div className="grid gap-4 lg:grid-cols-2">
        <APageSection
          title="Keyring & sessions"
          description="Clés maîtresses et déverrouillage temporaire (15 min)."
          action={
            <Link
              href="/shield/keys"
              className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
            >
              Gérer les clés
            </Link>
          }
        >
          {loading ? (
            <ASkeleton className="h-24" />
          ) : keyring ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <ABadge tone={keyring.configured ? "success" : "warning"}>
                  {keyring.configured ? "Configuré" : "Non configuré"}
                </ABadge>
                <ABadge tone={keyring.unlocked ? "success" : "neutral"}>
                  {keyring.unlocked ? "Déverrouillé" : "Verrouillé"}
                </ABadge>
                <ABadge tone="info">version {keyring.currentVersion}</ABadge>
                {keyring.unlocked ? (
                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                    expire {when(keyring.unlockExpiresAt, locale)}
                  </span>
                ) : null}
              </div>
              {keyringKeys.length > 0 ? (
                <ul className="mt-3 space-y-1.5">
                  {keyringKeys.map((key) => (
                    <li
                      key={`${key.kind}-${key.version}`}
                      className="flex items-center justify-between gap-2 text-[length:var(--a-text-sm)]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <KeyRound className="h-3.5 w-3.5 text-a-fg-muted" aria-hidden />
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg">
                          {key.kind} v{key.version}
                        </span>
                        <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {key.algorithm}
                        </span>
                      </span>
                      <ABadge
                        tone={key.status === "ACTIVE" ? "success" : "neutral"}
                      >
                        {key.status}
                      </ABadge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Aucune clé enregistrée — initialisez le keyring depuis la page
                  « Clés & sessions ».
                </p>
              )}
            </>
          ) : (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              État du keyring indisponible (permission ou API).
            </p>
          )}
        </APageSection>

        <APageSection
          title="Sauvegardes planifiées"
          description="Planification et rétention appliquées par le module Sauvegardes."
          action={
            <Link
              href="/backup"
              className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
            >
              Ouvrir Sauvegardes
            </Link>
          }
        >
          {loading ? (
            <ASkeleton className="h-24" />
          ) : schedule ? (
            <dl className="grid gap-2 text-[length:var(--a-text-sm)]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-a-fg-muted">Sauvegarde automatique</dt>
                <dd>
                  <ABadge
                    tone={schedule.autoBackup.enabled ? "success" : "neutral"}
                  >
                    {schedule.autoBackup.enabled ? "Activée" : "Désactivée"}
                  </ABadge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-a-fg-muted">Heure (Tunis)</dt>
                <dd className="a-mono text-[length:var(--a-text-xs)]">
                  {String(schedule.autoBackup.hourTunis).padStart(2, "0")}:00
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-a-fg-muted">Rétention automatique</dt>
                <dd>
                  <ABadge
                    tone={schedule.retention.enabled ? "success" : "neutral"}
                  >
                    {schedule.retention.enabled ? "Activée" : "Désactivée"}
                  </ABadge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-a-fg-muted">Heure rétention</dt>
                <dd className="a-mono text-[length:var(--a-text-xs)]">
                  {String(schedule.retention.hourTunis).padStart(2, "0")}:00
                </dd>
              </div>
              <p className="pt-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                Modifiable dans Réglages → Préférences → Sauvegardes.
              </p>
            </dl>
          ) : (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Planification indisponible (module Sauvegardes).
            </p>
          )}
        </APageSection>
      </div>

      <APageSection
        title="Seuils de surveillance"
        description="Alertes calculées par le tableau de bord et l’état logiciel."
      >
        <dl className="grid gap-2 text-[length:var(--a-text-sm)] sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-a-fg-muted">Checkpoint d’audit</dt>
            <dd className="inline-flex items-center gap-2">
              <span className="a-mono text-[length:var(--a-text-xs)]">
                signer sous 30 jours
              </span>
              <Link
                href="/shield/audit"
                className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
              >
                Intégrité
              </Link>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-a-fg-muted">Test de récupération</dt>
            <dd className="inline-flex items-center gap-2">
              <span className="a-mono text-[length:var(--a-text-xs)]">
                drill réussi sous 90 jours
              </span>
              <Link
                href="/shield/recovery"
                className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
              >
                Récupération
              </Link>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-a-fg-muted">Sauvegarde récente</dt>
            <dd className="inline-flex items-center gap-2">
              <span className="a-mono text-[length:var(--a-text-xs)]">
                alerte au-delà de 7 jours
              </span>
              <Link
                href="/shield/health"
                className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
              >
                État logiciel
              </Link>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-a-fg-muted">Monitoring</dt>
            <dd className="inline-flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-a-accent" aria-hidden />
              <Link
                href="/shield/health"
                className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
              >
                CPU · RAM · files · p95
              </Link>
            </dd>
          </div>
        </dl>
      </APageSection>
    </div>
  );
}

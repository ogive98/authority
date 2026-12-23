"use client";

import { useEffect, useState } from "react";
import { AButton } from "@/components/a";
import { useConnectivity } from "@/hooks/use-connectivity";
import {
  fetchLicenseBootstrapState,
  licenseDaysLeft,
  type LicenseBootstrapState,
} from "@/lib/license-bootstrap";
import { useNotificationsStore } from "@/stores/notifications-store";
import { cn } from "@/lib/utils";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlTime } from "@/lib/i18n/format";

function Dot({ tone }: { tone: "ok" | "warn" | "bad" | "idle" }) {
  return (
    <span
      className={cn(
        "inline-block h-2 w-2 shrink-0 rounded-full",
        tone === "ok" && "bg-a-success",
        tone === "warn" && "bg-a-warning",
        tone === "bad" && "bg-a-danger",
        tone === "idle" && "bg-a-fg-subtle",
      )}
      aria-hidden
    />
  );
}

function Row({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "ok" | "warn" | "bad" | "idle";
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
        <Dot tone={tone} />
        {label}
      </span>
      <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg">
        {value}
      </span>
    </div>
  );
}

type DesktopInfo = {
  version: string;
  packaged: boolean;
  platform: string;
  remoteVersion: string | null;
};

const LICENSE_STATUS_LABEL: Record<string, string> = {
  active: "active",
  grace: "grâce",
  expired: "expirée",
  invalid: "invalide",
};

/**
 * Préférences → Poste — connectivity diagnostics (Lot D).
 * Read-only: browser network, API latency, notification SSE state, desktop
 * version, licence and journal folder.
 */
export function PrefsConnectivityPanel({
  onOpenUpdates,
}: {
  onOpenUpdates?: () => void;
}) {
  const { online, api } = useConnectivity();
  const locale = useIntlLocale();
  const sseStatus = useNotificationsStore((s) => s.sseStatus);
  const [now, setNow] = useState(() => Date.now());
  const [desktop, setDesktop] = useState<DesktopInfo | null>(null);
  const [license, setLicense] = useState<LicenseBootstrapState | null>(null);
  const [systemBridge, setSystemBridge] = useState(false);
  const [logsNotice, setLogsNotice] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const updatesApi = window.electronAPI?.updates;
    if (updatesApi) {
      void updatesApi.info().then((res) => {
        if (!res.ok || !res.data) return;
        setDesktop({
          version: res.data.version,
          packaged: res.data.packaged,
          platform: res.data.platform,
          remoteVersion:
            res.data.remote?.available ? res.data.remote.feed.version : null,
        });
      });
    }
    setSystemBridge(Boolean(window.electronAPI?.system));
    let cancelled = false;
    void fetchLicenseBootstrapState().then((state) => {
      if (!cancelled) setLicense(state);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const openLogs = async () => {
    const bridge = window.electronAPI?.system;
    if (!bridge) return;
    const res = await bridge.openLogs();
    setLogsNotice(res.ok ? null : "Ouverture du dossier impossible.");
  };

  const apiTone = api.ok === true ? "ok" : api.ok === false ? "bad" : "idle";
  const apiValue =
    api.ok === true
      ? `${api.latencyMs ?? "—"} ms`
      : api.ok === false
        ? "indisponible"
        : "en attente";
  const sseTone =
    sseStatus === "connected"
      ? "ok"
      : sseStatus === "connecting"
        ? "warn"
        : sseStatus === "disconnected"
          ? "bad"
          : "idle";
  const sseLabel: Record<string, string> = {
    connected: "connecté",
    connecting: "reconnexion…",
    disconnected: "déconnecté",
    idle: "inactif",
  };
  const checked = api.checkedAt
    ? formatIntlTime(api.checkedAt, locale)
    : "—";
  const agoSec =
    api.checkedAt != null
      ? Math.max(0, Math.round((now - api.checkedAt) / 1000))
      : null;

  const licenseTone = license
    ? license.status === "active"
      ? "ok"
      : license.status === "grace"
        ? "warn"
        : license.status
          ? "bad"
          : "idle"
    : "idle";
  const licenseDays = license ? licenseDaysLeft(license) : null;
  const licenseValue = license
    ? [
        license.editionLabel ?? license.plan ?? "Licence",
        license.status ? (LICENSE_STATUS_LABEL[license.status] ?? license.status) : "inconnue",
        licenseDays != null ? `${licenseDays} j` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "indisponible";
  const versionValue = desktop
    ? `v${desktop.version} · ${desktop.packaged ? "installé" : "dev"}`
    : "navigateur";

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[length:var(--a-text-sm)] font-medium text-a-accent">
          Connectivité
        </p>
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Diagnostic local du poste : réseau navigateur, latence API et flux
          temps réel des notifications. Sonde{" "}
          <span className="a-mono">/health/live</span> toutes les 30 s.
        </p>
      </div>
      <div className="a-underlay rounded-[var(--a-radius-md)] px-3 py-2">
        <Row
          label="Réseau"
          tone={online ? "ok" : "bad"}
          value={online ? "en ligne" : "hors ligne"}
        />
        <Row label="API" tone={apiTone} value={apiValue} />
        <Row
          label="Flux notifications"
          tone={sseTone}
          value={sseLabel[sseStatus] ?? sseStatus}
        />
        <Row
          label="Dernier contrôle"
          tone="idle"
          value={
            agoSec == null
              ? "—"
              : agoSec < 60
                ? `${checked} · il y a ${agoSec} s`
                : checked
          }
        />
      </div>

      <div>
        <p className="text-[length:var(--a-text-sm)] font-medium text-a-accent">
          Poste
        </p>
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Version de l’application, état de la licence et journaux locaux.
        </p>
      </div>
      <div className="a-underlay rounded-[var(--a-radius-md)] px-3 py-2">
        <Row label="Version" tone="idle" value={versionValue} />
        <Row label="Licence" tone={licenseTone} value={licenseValue} />
        <Row
          label="Mise à jour"
          tone={desktop?.remoteVersion ? "warn" : "idle"}
          value={
            desktop
              ? desktop.remoteVersion
                ? `v${desktop.remoteVersion} disponible`
                : "aucune disponible"
              : "—"
          }
        />
        <div className="flex items-center justify-between gap-3 py-1.5">
          <span className="flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
            <Dot tone="idle" />
            Journaux
          </span>
          {systemBridge ? (
            <AButton type="button" size="sm" variant="secondary" onClick={() => void openLogs()}>
              Ouvrir le dossier
            </AButton>
          ) : (
            <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
              desktop uniquement
            </span>
          )}
        </div>
      </div>
      {logsNotice ? (
        <p className="text-[length:var(--a-text-xs)] text-a-danger" role="alert">
          {logsNotice}
        </p>
      ) : null}
      {onOpenUpdates ? (
        <AButton type="button" size="sm" variant="secondary" onClick={onOpenUpdates}>
          Ouvrir les mises à jour
        </AButton>
      ) : null}
    </div>
  );
}

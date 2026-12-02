"use client";

import { useCallback, useEffect, useState } from "react";
import { AButton } from "@/components/a";
import type { ElectronRemoteStatus } from "@/types/electron-api";
import { cn } from "@/lib/utils";

const SERVE_COMMAND = "tailscale serve --bg 3000";
const TAILSCALE_DOWNLOAD =
  "https://pkgs.tailscale.com/stable/tailscale-setup-latest.exe";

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
      <span className="a-mono truncate text-[length:var(--a-text-xs)] text-a-fg">
        {value}
      </span>
    </div>
  );
}

/**
 * Préférences → Poste — accès distant via Tailscale Serve.
 * L'API et la base restent sur la boucle locale ; seul le web (3000) est
 * exposé en HTTPS par Tailscale, pour les clients navigateur / PWA.
 */
export function PrefsRemoteAccessPanel() {
  const [bridgeReady, setBridgeReady] = useState(false);
  const [status, setStatus] = useState<ElectronRemoteStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async (force: boolean) => {
    const bridge = window.electronAPI?.remote;
    if (!bridge) return;
    setBusy(true);
    setError(null);
    try {
      const res = await bridge.status({ force });
      if (res.ok && res.data) {
        setStatus(res.data);
      } else {
        setError(res.message ?? "État Tailscale indisponible.");
      }
    } catch {
      setError("État Tailscale indisponible.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const bridge = window.electronAPI?.remote;
    if (!bridge) return;
    setBridgeReady(true);
    void refresh(false);
  }, [refresh]);

  const copy = async (value: string, message: string) => {
    setNotice(null);
    try {
      await navigator.clipboard.writeText(value);
      setNotice(message);
    } catch {
      setNotice("Copie impossible depuis cette fenêtre.");
    }
  };

  const openAccess = async () => {
    const bridge = window.electronAPI?.remote;
    if (!bridge) return;
    const res = await bridge.open();
    if (!res.ok) setError(res.message ?? "Ouverture impossible.");
  };

  if (!bridgeReady) return null;

  const installed = status?.installed ?? false;
  const running = status?.running ?? false;
  const reachable = status?.reachable ?? null;
  const url = status?.url ?? null;

  const tailscaleTone: "ok" | "warn" | "bad" | "idle" = !status
    ? "idle"
    : !installed
      ? "warn"
      : running
        ? "ok"
        : "bad";
  const tailscaleValue = !status
    ? "en attente"
    : !installed
      ? "non installé"
      : running
        ? "connecté"
        : `arrêté (${status.backendState})`;
  const serveTone: "ok" | "warn" | "bad" | "idle" =
    reachable === true ? "ok" : reachable === false ? "warn" : "idle";
  const serveValue =
    reachable === true ? "actif" : reachable === false ? "inactif" : "non vérifié";

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[length:var(--a-text-sm)] font-medium text-a-accent">
          Accès distant — Tailscale
        </p>
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Ouvre AUTHORITY aux autres postes du tailnet (navigateur ou PWA). La
          base et l’API restent sur la boucle locale ; seul le web est exposé en
          HTTPS par Tailscale Serve.
        </p>
      </div>

      <div className="a-underlay rounded-[var(--a-radius-md)] px-3 py-2">
        <Row label="Tailscale" tone={tailscaleTone} value={tailscaleValue} />
        <Row label="Nom tailnet" tone="idle" value={status?.dnsName || "—"} />
        <Row label="Service HTTPS" tone={serveTone} value={serveValue} />
        <Row label="Adresse" tone={url ? "ok" : "idle"} value={url ?? "—"} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <AButton
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void refresh(true)}
        >
          {busy ? "Vérification…" : "Vérifier à nouveau"}
        </AButton>
        {url ? (
          <>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void copy(url, "Adresse copiée.")}
            >
              Copier l’adresse
            </AButton>
            <AButton type="button" size="sm" variant="secondary" onClick={() => void openAccess()}>
              Ouvrir
            </AButton>
          </>
        ) : null}
      </div>

      {!installed && status ? (
        <div className="space-y-2">
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            Installez Tailscale sur ce poste, connectez-le à votre tailnet, puis
            relancez la vérification.
          </p>
          <a
            href={TAILSCALE_DOWNLOAD}
            target="_blank"
            rel="noreferrer"
            className="a-action-quiet inline-flex px-2 py-1 text-[12px] font-medium"
          >
            Télécharger Tailscale (Windows) →
          </a>
        </div>
      ) : null}

      {installed && !running ? (
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
          Ouvrez Tailscale et connectez ce poste au tailnet.
        </p>
      ) : null}

      {installed && running && reachable !== true ? (
        <div className="space-y-2">
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            Le service HTTPS n’est pas encore actif. Activez MagicDNS et les
            certificats HTTPS dans la console Tailscale, puis exécutez une fois
            la commande suivante dans PowerShell (en administrateur si l’accès
            est refusé) :
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="a-mono rounded-[var(--a-radius-sm)] bg-a-surface px-2 py-1 text-[length:var(--a-text-xs)] text-a-fg">
              {SERVE_COMMAND}
            </code>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void copy(SERVE_COMMAND, "Commande copiée.")}
            >
              Copier la commande
            </AButton>
          </div>
        </div>
      ) : null}

      {reachable === true && url ? (
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
          Accessible depuis un autre poste du tailnet à l’adresse ci-dessus
          (navigateur ou PWA). Jusqu’à 5 utilisateurs selon la licence.
        </p>
      ) : null}

      <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
        Le poste serveur doit rester allumé et AUTHORITY ouvert. Aucun port
        n’est ouvert sur le réseau local : uniquement le tailnet.
      </p>

      {error ? (
        <p className="text-[length:var(--a-text-xs)] text-a-danger" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted" role="status">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

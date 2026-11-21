"use client";

import { useEffect, useState } from "react";
import { useConnectivity } from "@/hooks/use-connectivity";
import { useNotificationsStore } from "@/stores/notifications-store";
import { cn } from "@/lib/utils";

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

/**
 * Préférences → Poste — connectivity diagnostics (Lot D).
 * Read-only: browser network, API latency, notification SSE state.
 */
export function PrefsConnectivityPanel() {
  const { online, api } = useConnectivity();
  const sseStatus = useNotificationsStore((s) => s.sseStatus);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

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
    ? new Date(api.checkedAt).toLocaleTimeString()
    : "—";
  const agoSec =
    api.checkedAt != null
      ? Math.max(0, Math.round((now - api.checkedAt) / 1000))
      : null;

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
    </div>
  );
}

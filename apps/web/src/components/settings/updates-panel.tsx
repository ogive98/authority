"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ABadge, AButton } from "@/components/a";
import { softPanel } from "@/lib/d294-ui";
import type {
  ElectronUpdateHistoryEntry,
  ElectronUpdateInfo,
  ElectronUpdatePreview,
  ElectronUpdatesApi,
} from "@/types/electron-api";

type Phase =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "ready"; preview: ElectronUpdatePreview }
  | { kind: "installing"; version: string }
  | { kind: "error"; message: string };

const STATUS_META: Record<
  ElectronUpdateHistoryEntry["status"],
  { tone: "success" | "warning" | "danger"; label: string }
> = {
  applied: { tone: "success", label: "Appliquée" },
  validated: { tone: "warning", label: "Vérifiée" },
  rejected: { tone: "danger", label: "Refusée" },
};

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 * 1024
    ? `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`
    : `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
}

/** Prefs — mise à jour desktop via fichier .authupdate (IPC updates:*). */
export function UpdatesPanel({ onOpenBackup }: { onOpenBackup?: () => void }) {
  const [bridge, setBridge] = useState<ElectronUpdatesApi | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [info, setInfo] = useState<ElectronUpdateInfo | null>(null);
  const autoPicked = useRef(false);

  const refreshInfo = useCallback(async (api: ElectronUpdatesApi) => {
    const res = await api.info();
    if (res.ok && res.data) setInfo(res.data);
  }, []);

  useEffect(() => {
    const api = window.electronAPI?.updates;
    if (!api) {
      setPhase({ kind: "unavailable" });
      return;
    }
    setBridge(api);
    let cancelled = false;
    void (async () => {
      const res = await api.info();
      if (cancelled) return;
      if (!res.ok || !res.data) {
        setPhase({ kind: "error", message: res.message ?? "Informations indisponibles." });
        return;
      }
      setInfo(res.data);
      setPhase({ kind: "idle" });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const pick = useCallback(async () => {
    if (!bridge) return;
    setPhase({ kind: "checking" });
    const res = await bridge.pick();
    if (res.ok && res.data) {
      setPhase({ kind: "ready", preview: res.data });
    } else if (res.canceled) {
      setPhase({ kind: "idle" });
    } else {
      setPhase({ kind: "error", message: res.message ?? "Fichier refusé." });
    }
    await refreshInfo(bridge);
  }, [bridge, refreshInfo]);

  useEffect(() => {
    if (!bridge) return undefined;
    return bridge.onRequestPicker(() => {
      void pick();
    });
  }, [bridge, pick]);

  useEffect(() => {
    if (!bridge || autoPicked.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("update") !== "1") return;
    autoPicked.current = true;
    window.history.replaceState(null, "", "/settings#updates");
    void pick();
  }, [bridge, pick]);

  const apply = useCallback(async () => {
    if (!bridge || phase.kind !== "ready") return;
    const version = phase.preview.manifest.version;
    setPhase({ kind: "installing", version });
    const res = await bridge.apply(phase.preview.token);
    if (!res.ok) {
      setPhase({ kind: "error", message: res.message ?? "Installation impossible." });
    }
  }, [bridge, phase]);

  const cancel = useCallback(async () => {
    if (!bridge) return;
    await bridge.cancel();
    setPhase({ kind: "idle" });
  }, [bridge]);

  return (
    <section className={`${softPanel} max-w-xl space-y-6`}>
      <div>
        <p className="text-[length:var(--a-text-sm)] font-medium text-a-accent">
          Version installée
        </p>
        <p className="mt-1 text-[length:var(--a-text-xs)] leading-snug text-a-fg-muted">
          Les mises à jour s’installent depuis un fichier{" "}
          <span className="a-mono">.authupdate</span> : AUTHORITY vérifie
          l’empreinte SHA-256, s’arrête proprement, lance l’installeur, puis vous
          relancez l’application.
        </p>
        <p className="a-mono mt-2 text-[length:var(--a-text-lg)] text-a-fg">
          {info?.version ?? "—"}
        </p>
      </div>

      {phase.kind === "unavailable" ? (
        <p className="text-[length:var(--a-text-xs)] leading-snug text-a-fg-muted">
          Cette page est ouverte dans un navigateur : seule l’application
          desktop AUTHORITY peut vérifier un fichier et lancer l’installeur.
        </p>
      ) : null}

      {phase.kind === "loading" ? (
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
          Lecture de la version…
        </p>
      ) : null}

      {phase.kind === "idle" ? (
        <div className="flex flex-wrap items-center gap-2">
          <AButton type="button" size="sm" variant="primary" onClick={() => void pick()}>
            Installer une mise à jour…
          </AButton>
          <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            Fichier attendu : <span className="a-mono">AUTHORITY-x.y.z.authupdate</span>
          </span>
        </div>
      ) : null}

      {phase.kind === "checking" ? (
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted" role="status">
          Vérification du fichier — empreinte SHA-256 en cours…
        </p>
      ) : null}

      {phase.kind === "error" ? (
        <div className="space-y-3">
          <p className="border-l border-a-danger px-3 py-1 text-[length:var(--a-text-xs)] leading-relaxed text-a-danger" role="alert">
            {phase.message}
          </p>
          <AButton type="button" size="sm" variant="secondary" onClick={() => void pick()}>
            Choisir un autre fichier
          </AButton>
        </div>
      ) : null}

      {phase.kind === "ready" ? (
        <div className="space-y-4 border-t border-[color:var(--a-border-subtle)] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[length:var(--a-text-md)] font-medium text-a-fg">
              AUTHORITY {phase.preview.manifest.version}
            </p>
            <ABadge tone="accent">Prête à installer</ABadge>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[length:var(--a-text-xs)]">
            <dt className="text-a-fg-subtle">Publiée</dt>
            <dd className="text-a-fg-muted">{formatDate(phase.preview.manifest.releasedAt)}</dd>
            <dt className="text-a-fg-subtle">Taille</dt>
            <dd className="text-a-fg-muted">{formatSize(phase.preview.sizeBytes)}</dd>
            <dt className="text-a-fg-subtle">Installeur</dt>
            <dd className="a-mono truncate text-a-fg-muted">
              {phase.preview.manifest.installer}
            </dd>
            <dt className="text-a-fg-subtle">SHA-256</dt>
            <dd className="a-mono truncate text-a-fg-muted">
              {phase.preview.manifest.sha256.slice(0, 24)}…
            </dd>
            {phase.preview.manifest.minVersion ? (
              <>
                <dt className="text-a-fg-subtle">Minimum</dt>
                <dd className="text-a-fg-muted">{phase.preview.manifest.minVersion}</dd>
              </>
            ) : null}
          </dl>
          {phase.preview.manifest.notes ? (
            <div>
              <p className="mb-1 text-[length:var(--a-text-sm)] font-medium text-a-fg">
                Nouveautés
              </p>
              <p className="whitespace-pre-line text-[length:var(--a-text-xs)] leading-relaxed text-a-fg-muted">
                {phase.preview.manifest.notes}
              </p>
            </div>
          ) : null}
          {phase.preview.sameVersion ? (
            <p className="text-[length:var(--a-text-xs)] leading-snug text-a-warning">
              Cette version est déjà installée : l’opération la réinstalle.
            </p>
          ) : null}
          {phase.preview.devMode ? (
            <p className="text-[length:var(--a-text-xs)] leading-snug text-a-warning">
              Mode développement : l’application sera fermée après la préparation du fichier.
            </p>
          ) : null}
          <p className="text-[length:var(--a-text-xs)] leading-snug text-a-fg-muted">
            {onOpenBackup ? (
              <>
                Par précaution, vous pouvez faire une{" "}
                <button
                  type="button"
                  className="text-a-accent underline"
                  onClick={onOpenBackup}
                >
                  sauvegarde
                </button>{" "}
                avant de lancer l’installation.
              </>
            ) : (
              <>Une sauvegarde préalable est recommandée avant l’installation.</>
            )}{" "}
            AUTHORITY s’arrêtera, l’installeur s’ouvrira ; relancez ensuite
            AUTHORITY depuis le menu Démarrer.
          </p>
          <div className="flex flex-wrap gap-2">
            <AButton type="button" size="sm" variant="primary" onClick={() => void apply()}>
              Installer et quitter
            </AButton>
            <AButton type="button" size="sm" variant="secondary" onClick={() => void cancel()}>
              Annuler
            </AButton>
          </div>
        </div>
      ) : null}

      {phase.kind === "installing" ? (
        <div className="space-y-2" role="status">
          <p className="text-[length:var(--a-text-sm)] text-a-fg">
            Installation de AUTHORITY {phase.version}…
          </p>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            Fermeture des services, copie de l’installeur puis ouverture du
            programme d’installation. L’application va se fermer.
          </p>
        </div>
      ) : null}

      {info && info.history.length > 0 ? (
        <div className="border-t border-[color:var(--a-border-subtle)] pt-4">
          <p className="mb-2 text-[length:var(--a-text-sm)] font-medium text-a-fg">
            Historique récent
          </p>
          <ul className="space-y-2">
            {info.history.map((entry) => {
              const meta = STATUS_META[entry.status];
              return (
                <li
                  key={`${entry.at}-${entry.file}-${entry.status}`}
                  className="flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[length:var(--a-text-sm)] text-a-fg">
                      {entry.from} → {entry.to ?? "—"}
                    </p>
                    <p className="truncate text-[length:var(--a-text-xs)] text-a-fg-muted">
                      {entry.file} · {formatDate(entry.at)}
                    </p>
                    {entry.status === "rejected" && entry.reason ? (
                      <p className="text-[length:var(--a-text-xs)] text-a-danger">
                        {entry.reason}
                      </p>
                    ) : null}
                  </div>
                  <ABadge tone={meta.tone}>{meta.label}</ABadge>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

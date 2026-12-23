"use client";

import { useCallback, useEffect, useState } from "react";
import { AButton, AEmptyState, ASkeleton } from "@/components/a";
import { BackupCompanyFilesBrowser } from "@/components/backup/backup-company-files-browser";
import {
  createSpecificFoldersJob,
  fetchSpecificFolderJob,
  fetchSpecificFoldersConfig,
  fetchSpecificFoldersRoots,
  previewSpecificFolders,
  specificFoldersDownloadHref,
  type SpecificFolderDestinationMode,
  type SpecificFoldersConfig,
} from "@/lib/backup-api";
import { softSelect } from "@/lib/d294-ui";
import { useUiT } from "@/lib/i18n/route-labels";
import { formatIntlDecimal } from "@/lib/i18n/format";

type DestMode = SpecificFolderDestinationMode;

type RootDir = {
  relativePath: string;
  name: string;
  accessible: boolean;
  source: "SANDBOX" | "ALLOWED_ROOT";
  absolutePath?: string;
};

/** Browse admin-allowed roots (D315) — select a root or any subfolder. */
function AllowedRootExplorer({
  roots,
  selected,
  onToggle,
  disabled,
}: {
  roots: string[];
  selected: string[];
  onToggle: (relativePath: string) => void;
  disabled: boolean;
}) {
  const { t } = useUiT();
  const [crumbs, setCrumbs] = useState<string[]>([]);
  const [dirs, setDirs] = useState<RootDir[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parent = crumbs.length ? crumbs[crumbs.length - 1] : "";

  const load = useCallback(async (at: string) => {
    setLoading(true);
    setError(null);
    const res = await fetchSpecificFoldersRoots(at);
    setLoading(false);
    if (!res.data) {
      setError(res.message ?? "Liste indisponible");
      return;
    }
    setDirs(res.data.directories.filter((d) => d.source === "ALLOWED_ROOT"));
  }, []);

  useEffect(() => {
    void load(parent);
  }, [load, parent]);

  if (roots.length === 0) return null;

  return (
    <div className="space-y-2 rounded-[var(--a-radius-md)] border border-a-border px-3 py-2">
      <div className="flex flex-wrap items-center gap-2 text-[length:var(--a-text-sm)]">
        <button
          type="button"
          className="text-a-accent hover:underline"
          onClick={() => setCrumbs([])}
        >
          {t("Racines autorisées")}
        </button>
        {crumbs.map((c, i) => (
          <button
            key={c}
            type="button"
            className="text-a-accent hover:underline"
            onClick={() => setCrumbs(crumbs.slice(0, i + 1))}
          >
            / {c.replace(/^abs:/, "").split(/[\\/]/).filter(Boolean).pop()}
          </button>
        ))}
      </div>
      {loading ? <ASkeleton lines={3} /> : null}
      {error ? (
        <p className="text-[length:var(--a-text-sm)] text-a-danger">{t(error)}</p>
      ) : null}
      <ul className="space-y-1">
        {dirs.map((dir) => {
          const checked = selected.includes(dir.relativePath);
          return (
            <li key={dir.relativePath} className="flex flex-wrap items-center gap-3">
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled || !dir.accessible}
                onChange={() => onToggle(dir.relativePath)}
                aria-label={dir.relativePath}
              />
              <span className="text-[length:var(--a-text-sm)]">{dir.name}/</span>
              <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                {dir.absolutePath ?? dir.relativePath.replace(/^abs:/, "")}
              </span>
              <button
                type="button"
                className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
                onClick={() => setCrumbs([...crumbs, dir.relativePath])}
              >
                {t("Parcourir")}
              </button>
              {!dir.accessible ? (
                <span className="text-[length:var(--a-text-xs)] text-a-danger">
                  {t("inaccessible")}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function formatBytes(n: number, locale: string) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${formatIntlDecimal(n / 1024, locale, 1)} KB`;
  return `${formatIntlDecimal(n / (1024 * 1024), locale, 1)} MB`;
}

/** D313/D314 — Specific folder backup under company sandbox (D294). */
export function BackupSpecificFoldersPanel({
  onDone,
}: {
  onDone?: () => void;
}) {
  const { t, locale } = useUiT();
  const [config, setConfig] = useState<SpecificFoldersConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [dest, setDest] = useState<DestMode>("LOCAL_DISK");
  const [preview, setPreview] = useState<{
    filesIncluded: number;
    filesExcluded: number;
    totalSizeBytes: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [downloadBackupId, setDownloadBackupId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const cfg = await fetchSpecificFoldersConfig();
    if (!cfg.data) {
      setError(cfg.message ?? "Config indisponible");
      return;
    }
    setConfig(cfg.data);
    setSelected(cfg.data.defaultSelection);
    const usable = (mode: DestMode) => {
      const meta = cfg.data!.destinations[mode];
      if (!meta?.allowed || !meta.supported) return false;
      if (
        (mode === "SYNCED_FOLDER" || mode === "EXTERNAL_DISK") &&
        !meta.path?.trim()
      ) {
        return false;
      }
      return true;
    };
    const preferred: DestMode[] = [
      "LOCAL_DISK",
      "SYNCED_FOLDER",
      "EXTERNAL_DISK",
      "DOWNLOAD",
    ];
    setDest(preferred.find(usable) ?? "LOCAL_DISK");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    const tick = async () => {
      const res = await fetchSpecificFolderJob(jobId);
      if (cancelled || !res.data) return;
      setProgress(res.data.progress);
      if (res.data.backupStatus === "VERIFIED") {
        setFlash(t("Sauvegarde dossiers terminée."));
        if (dest === "DOWNLOAD" && res.data.downloadReady) {
          setDownloadBackupId(res.data.backupId);
        }
        setJobId(null);
        onDone?.();
        return;
      }
      if (res.data.status === "FAILED" || res.data.backupStatus === "FAILED") {
        setFlash(res.data.errorMessage ?? t("Échec sauvegarde dossiers."));
        setJobId(null);
        return;
      }
      window.setTimeout(() => void tick(), 800);
    };
    void tick();
    return () => {
      cancelled = true;
    };
  }, [jobId, dest, onDone, t]);

  if (!config && !error) {
    return <ASkeleton lines={6} />;
  }
  if (error) {
    return (
      <p className="text-[length:var(--a-text-sm)] text-a-danger">{t(error)}</p>
    );
  }
  if (!config) return null;

  if (!config.enabled) {
    return (
      <AEmptyState
        title={t("Dossiers spécifiques désactivés")}
        description={t(
          "Activez la fonctionnalité dans Préférences → Sauvegarde.",
        )}
        actionLabel={t("Ouvrir Prefs")}
        onAction={() => {
          window.location.href = "/settings#backup";
        }}
      />
    );
  }

  async function onPreview() {
    if (selected.length === 0) return;
    setBusy(true);
    setFlash(null);
    const res = await previewSpecificFolders({
      folders: selected,
      includePatterns: config!.includePatterns,
      excludePatterns: config!.excludePatterns,
    });
    setBusy(false);
    if (!res.data) {
      setFlash(res.message ?? t("Aperçu impossible."));
      return;
    }
    setPreview(res.data);
  }

  async function onStart() {
    if (selected.length === 0) {
      setFlash(t("Sélectionnez au moins un dossier."));
      return;
    }
    const destMeta = config!.destinations[dest];
    if (!destMeta?.allowed || !destMeta?.supported) {
      setFlash(t("Destination non autorisée."));
      return;
    }
    setBusy(true);
    setFlash(null);
    setDownloadBackupId(null);
    const res = await createSpecificFoldersJob({
      folders: selected,
      destinationMode: dest,
      includePatterns: config!.includePatterns,
      excludePatterns: config!.excludePatterns,
      verifyAfterBackup: config!.verifyAfterBackup,
    });
    setBusy(false);
    if (!res.data) {
      setFlash(res.message ?? t("Création job échouée."));
      return;
    }
    setJobId(res.data.jobId);
    setProgress(0);
    setFlash(t("Job démarré — Thunder / exécution domaine."));
  }

  const unsupportedDests = Object.entries(config.destinations).filter(
    ([, v]) => !v.supported,
  );
  const selectedDest = config.destinations[dest];
  const destPath =
    selectedDest && "path" in selectedDest && selectedDest.path
      ? selectedDest.path
      : "";

  return (
    <div className="space-y-6">
      {flash ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-surface-3 px-3 py-2 text-[length:var(--a-text-sm)] text-a-fg">
          {t(flash)}
        </p>
      ) : null}

      <section className="space-y-3">
        <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
          {t("Dossiers métier à sauvegarder")}
        </h3>
        <BackupCompanyFilesBrowser
          mode="select"
          config={config}
          selected={selected}
          allowSelection={config.allowUserSelection}
          onSelectedChange={setSelected}
        />
        {config.allowOutsideSandbox && config.allowedRoots.length > 0 ? (
          <AllowedRootExplorer
            roots={config.allowedRoots}
            selected={selected}
            disabled={!config.allowUserSelection || Boolean(jobId)}
            onToggle={(rel) =>
              setSelected((cur) =>
                cur.includes(rel) ? cur.filter((p) => p !== rel) : [...cur, rel],
              )
            }
          />
        ) : null}
        {selected.length > 0 ? (
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            {t("Sélection")} :{" "}
            <span className="a-mono text-a-fg">{selected.join(", ")}</span>
          </p>
        ) : null}
      </section>

      <section className="space-y-2">
        <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
          {t("Destination")}
        </h3>
        <select
          className={softSelect}
          value={dest}
          disabled={busy || Boolean(jobId)}
          onChange={(e) => setDest(e.target.value as DestMode)}
        >
          {(
            [
              ["LOCAL_DISK", "Disque local (artefact serveur)"],
              ["SYNCED_FOLDER", "Dossier cloud synchronisé (Drive/OneDrive)"],
              ["EXTERNAL_DISK", "Disque externe"],
              ["DOWNLOAD", "Téléchargement"],
            ] as const
          ).map(([value, label]) => {
            const meta = config.destinations[value];
            const needsPath =
              value === "SYNCED_FOLDER" || value === "EXTERNAL_DISK";
            const missingPath = needsPath && !meta?.path?.trim();
            return (
              <option
                key={value}
                value={value}
                disabled={!meta?.allowed || !meta?.supported || missingPath}
              >
                {t(label)}
                {!meta?.allowed ? ` — ${t("refusé Prefs")}` : ""}
                {missingPath ? ` — ${t("chemin non configuré")}` : ""}
              </option>
            );
          })}
        </select>
        {destPath ? (
          <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
            {t("Dossier de destination")} : {destPath}
          </p>
        ) : null}
        {dest === "EXTERNAL_DISK" ? (
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            {t(
              "Disque absent → la sauvegarde échoue explicitement (aucune écriture ailleurs).",
            )}
          </p>
        ) : null}
        {unsupportedDests.length > 0 ? (
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            {t("Non supporté pour l’instant")} :{" "}
            {unsupportedDests.map(([k]) => k).join(", ")}
          </p>
        ) : null}
      </section>

      {preview ? (
        <p className="text-[length:var(--a-text-sm)] text-a-fg">
          {t("Aperçu")} : {preview.filesIncluded} {t("fichiers")} ·{" "}
          {formatBytes(preview.totalSizeBytes, locale)} · {preview.filesExcluded}{" "}
          {t("exclus")}
        </p>
      ) : null}

      {jobId && progress != null ? (
        <p className="a-mono text-[length:var(--a-text-sm)] text-a-fg">
          {t("Progression")} : {progress}%
        </p>
      ) : null}

      {downloadBackupId ? (
        <a
          className="inline-flex text-[length:var(--a-text-sm)] text-a-accent underline"
          href={specificFoldersDownloadHref(downloadBackupId)}
        >
          {t("Télécharger l’archive métier")}
        </a>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <AButton
          type="button"
          variant="secondary"
          disabled={busy || selected.length === 0 || Boolean(jobId)}
          onClick={() => void onPreview()}
        >
          {t("Aperçu")}
        </AButton>
        <AButton
          type="button"
          variant="primary"
          disabled={busy || selected.length === 0 || Boolean(jobId)}
          onClick={() => void onStart()}
        >
          {dest === "DOWNLOAD"
            ? t("Télécharger dossiers métier")
            : t("Lancer la sauvegarde")}
        </AButton>
      </div>
    </div>
  );
}

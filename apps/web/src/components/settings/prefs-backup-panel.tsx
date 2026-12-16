"use client";

import { useCallback, useEffect, useState } from "react";
import { AButton, AErrorState, ASkeleton } from "@/components/a";
import { PrefsToggleRow } from "@/components/settings/prefs-toggle-row";
import { softPanel, softSelect } from "@/lib/d294-ui";
import { useUiT } from "@/lib/i18n/route-labels";
import {
  fetchEffectiveSettings,
  putCompanySetting,
} from "@/lib/settings";

type OkState = {
  kind: "ok";
  retentionEnabled: boolean;
  keepDays: string;
  lockedNeverDelete: boolean;
  scheduleEnabled: boolean;
  scheduleHour: string;
  safetyRequired: boolean;
  autoEnabled: boolean;
  autoHour: string;
  autoScope: "CONFIGURATION" | "DATABASE";
  preAction: boolean;
  specificEnabled: boolean;
  specificAllowUser: boolean;
  specificVerify: boolean;
  specificAutoEnabled: boolean;
  specificAutoHour: string;
  allowDownload: boolean;
  allowLocalDisk: boolean;
  localSubpath: string;
  allowSyncedFolder: boolean;
  syncedFolderPath: string;
  allowExternalDisk: boolean;
  externalDiskPath: string;
  externalAlert: boolean;
  allowOutsideSandbox: boolean;
  allowedRootsText: string;
  ghostEnabled: boolean;
  ghostHour: string;
  ghostFoldersText: string;
  ghostDestination: string;
};

type BackupPrefsState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | OkState;

function boolFrom(settings: Array<{ key: string; value: unknown }>, key: string, fallback: boolean) {
  const row = settings.find((s) => s.key === key);
  if (!row) return fallback;
  return row.value === true;
}

function numFrom(settings: Array<{ key: string; value: unknown }>, key: string, fallback: string) {
  const row = settings.find((s) => s.key === key);
  if (row == null) return fallback;
  if (typeof row.value === "number") return String(row.value);
  if (typeof row.value === "string") return row.value;
  return fallback;
}

function strFrom(
  settings: Array<{ key: string; value: unknown }>,
  key: string,
  fallback: string,
) {
  const row = settings.find((s) => s.key === key);
  if (row == null) return fallback;
  if (typeof row.value === "string") return row.value;
  return fallback;
}

function listFrom(settings: Array<{ key: string; value: unknown }>, key: string) {
  const row = settings.find((s) => s.key === key);
  if (!row || !Array.isArray(row.value)) return "";
  return row.value.filter((v): v is string => typeof v === "string").join("\n");
}

function linesToArray(text: string) {
  return text
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function scopeFrom(
  settings: Array<{ key: string; value: unknown }>,
): "CONFIGURATION" | "DATABASE" {
  const row = settings.find((s) => s.key === "backup.autoBackup.scope");
  return row?.value === "CONFIGURATION" ? "CONFIGURATION" : "DATABASE";
}

type HourField = "ghostHour" | "autoHour" | "scheduleHour" | "specificAutoHour";

function hourPatch(field: HourField, value: string): Partial<OkState> {
  switch (field) {
    case "ghostHour":
      return { ghostHour: value };
    case "autoHour":
      return { autoHour: value };
    case "scheduleHour":
      return { scheduleHour: value };
    case "specificAutoHour":
      return { specificAutoHour: value };
  }
}

/** Prefs compartment — Backup & Recovery company settings (D308/D315). */
export function PrefsBackupPanel() {
  const { t } = useUiT();
  const [state, setState] = useState<BackupPrefsState>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const res = await fetchEffectiveSettings();
    if (!res.ok) {
      setState({ kind: "error", message: res.message });
      return;
    }
    const s = res.data.settings;
    setState({
      kind: "ok",
      retentionEnabled: boolFrom(s, "backup.retention.enabled", false),
      keepDays: numFrom(s, "backup.retention.keepDays", "30"),
      lockedNeverDelete: boolFrom(s, "backup.retention.lockedNeverDelete", true),
      scheduleEnabled: boolFrom(s, "backup.schedule.enabled", false),
      scheduleHour: numFrom(s, "backup.schedule.hourTunis", "3"),
      safetyRequired: boolFrom(s, "backup.restore.safetyBackup.required", true),
      autoEnabled: boolFrom(s, "backup.autoBackup.enabled", false),
      autoHour: numFrom(s, "backup.autoBackup.hourTunis", "2"),
      autoScope: scopeFrom(s),
      preAction: boolFrom(s, "backup.preActionSnapshot.enabled", true),
      specificEnabled: boolFrom(s, "backup.specificFolders.enabled", false),
      specificAllowUser: boolFrom(
        s,
        "backup.specificFolders.allowUserSelection",
        true,
      ),
      specificVerify: boolFrom(
        s,
        "backup.specificFolders.verifyAfterBackup",
        true,
      ),
      specificAutoEnabled: boolFrom(
        s,
        "backup.specificFolders.auto.enabled",
        false,
      ),
      specificAutoHour: numFrom(s, "backup.specificFolders.auto.hourTunis", "23"),
      allowDownload: boolFrom(s, "backup.destination.allowDownload", true),
      allowLocalDisk: boolFrom(s, "backup.destination.allowLocalDisk", true),
      localSubpath: strFrom(s, "backup.destination.localSubpath", ""),
      allowSyncedFolder: boolFrom(
        s,
        "backup.destination.allowSyncedFolder",
        false,
      ),
      syncedFolderPath: strFrom(
        s,
        "backup.destination.syncedFolder.path",
        "",
      ),
      allowExternalDisk: boolFrom(
        s,
        "backup.destination.allowExternalDisk",
        false,
      ),
      externalDiskPath: strFrom(
        s,
        "backup.destination.externalDisk.path",
        "",
      ),
      externalAlert: boolFrom(
        s,
        "backup.destination.externalDisk.alertOnMissing",
        true,
      ),
      allowOutsideSandbox: boolFrom(
        s,
        "backup.sources.allowOutsideSandbox",
        false,
      ),
      allowedRootsText: listFrom(s, "backup.sources.allowedRoots"),
      ghostEnabled: boolFrom(s, "backup.ghost.enabled", false),
      ghostHour: numFrom(s, "backup.ghost.hourTunis", "23"),
      ghostFoldersText: listFrom(s, "backup.ghost.folders"),
      ghostDestination: strFrom(s, "backup.ghost.destination", "LOCAL_DISK"),
    });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function put(
    key: string,
    value: unknown,
    patch: (prev: OkState) => Partial<OkState>,
  ) {
    if (state.kind !== "ok") return;
    setBusy(true);
    setMsg(null);
    const res = await putCompanySetting(key, value);
    setBusy(false);
    if (!res.ok) {
      setMsg(res.message);
      return;
    }
    setState({ ...state, ...patch(state) });
    setMsg("Préférence Backup enregistrée.");
  }

  if (state.kind === "loading") {
    return <ASkeleton className="h-48 w-full max-w-xl" />;
  }
  if (state.kind === "error") {
    return (
      <AErrorState message={state.message} retryable onRetry={() => void load()} />
    );
  }

  const hourInput = (
    key: string,
    value: string,
    field: HourField,
    label: string,
    disabled: boolean,
  ) => (
    <label className="flex flex-col gap-1 py-2 text-[length:var(--a-text-sm)]">
      <span className="text-a-fg-muted">{label}</span>
      <input
        type="number"
        min={0}
        max={23}
        className={softSelect}
        value={value}
        disabled={disabled}
        onChange={(e) =>
          setState({ ...state, ...hourPatch(field, e.target.value) })
        }
        onBlur={() => {
          const n = Number(value);
          if (!Number.isInteger(n) || n < 0 || n > 23) return;
          void put(key, n, () => hourPatch(field, String(n)));
        }}
      />
    </label>
  );

  return (
    <section className={`${softPanel} max-w-xl space-y-6`}>
      <div>
        <h2 className="text-[length:var(--a-text-md)] font-medium text-a-accent">
          {t("Backup & Recovery")}
        </h2>
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          {t(
            "Sauvegarde locale, destination (dossier synchronisé, disque externe), dossiers et rétention.",
          )}
        </p>
      </div>

      {msg ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-surface-3 px-3 py-2 text-[length:var(--a-text-sm)] text-a-fg">
          {t(msg)}
        </p>
      ) : null}

      <div className="space-y-1">
        <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
          {t("1. Sauvegarde silencieuse")}
        </h3>
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
          {t(
            "Une sauvegarde par jour à l’heure de Tunis, sans fenêtre ni popup. Trace conservée dans l’historique et l’audit.",
          )}
        </p>
        <PrefsToggleRow
          title={t("Activer la sauvegarde silencieuse")}
          description={t(
            "Prend le pas sur l’auto-backup classique quand il est activé.",
          )}
          checked={state.ghostEnabled}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.ghost.enabled", on, () => ({ ghostEnabled: on }))
          }
        />
        {hourInput(
          "backup.ghost.hourTunis",
          state.ghostHour,
          "ghostHour",
          t("Heure Tunis (silencieuse)"),
          busy || !state.ghostEnabled,
        )}
        <label className="flex flex-col gap-1 py-2 text-[length:var(--a-text-sm)]">
          <span className="text-a-fg-muted">{t("Destination silencieuse")}</span>
          <select
            className={softSelect}
            value={state.ghostDestination}
            disabled={busy || !state.ghostEnabled}
            onChange={(e) => {
              const v = e.target.value;
              void put("backup.ghost.destination", v, () => ({
                ghostDestination: v,
              }));
            }}
          >
            <option value="LOCAL_DISK">{t("Disque local (serveur)")}</option>
            <option value="SYNCED_FOLDER">
              {t("Dossier cloud synchronisé")}
            </option>
            <option value="EXTERNAL_DISK">{t("Disque externe")}</option>
          </select>
        </label>
        <details className="text-[length:var(--a-text-sm)]">
          <summary className="cursor-pointer py-2 text-a-fg-muted">
            {t("Dossiers sauvegardés (avancé)")}
          </summary>
          <label className="flex flex-col gap-1 py-2">
            <span className="text-a-fg-muted">
              {t("Un dossier par ligne — vide = sélection par défaut")}
            </span>
            <textarea
              className={`${softSelect} min-h-24`}
              value={state.ghostFoldersText}
              disabled={busy || !state.ghostEnabled}
              onChange={(e) =>
                setState({ ...state, ghostFoldersText: e.target.value })
              }
              onBlur={() => {
                const arr = linesToArray(state.ghostFoldersText);
                void put("backup.ghost.folders", arr, () => ({
                  ghostFoldersText: arr.join("\n"),
                }));
              }}
            />
          </label>
        </details>
      </div>

      <div className="space-y-1">
        <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
          {t("2. Où sauvegarder")}
        </h3>
        <PrefsToggleRow
          title={t("Disque local (serveur)")}
          description={t("Sous data/backups/{companyId}/.")}
          checked={state.allowLocalDisk}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.destination.allowLocalDisk", on, () => ({
              allowLocalDisk: on,
            }))
          }
        />
        <label className="flex flex-col gap-1 py-2 text-[length:var(--a-text-sm)]">
          <span className="text-a-fg-muted">
            {t("Sous-chemin disque local (relatif)")}
          </span>
          <input
            className={softSelect}
            value={state.localSubpath}
            disabled={busy || !state.allowLocalDisk}
            placeholder={t("ex. archives/2026")}
            onChange={(e) =>
              setState({ ...state, localSubpath: e.target.value })
            }
            onBlur={() => {
              void put(
                "backup.destination.localSubpath",
                state.localSubpath.trim(),
                () => ({ localSubpath: state.localSubpath.trim() }),
              );
            }}
          />
          <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            {t("Sous data/backups/{companyId}/ — pas de chemins absolus ni ..")}
          </span>
        </label>
        <PrefsToggleRow
          title={t("Autoriser le téléchargement")}
          description={t("Télécharger les archives de dossiers depuis /backup.")}
          checked={state.allowDownload}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.destination.allowDownload", on, () => ({
              allowDownload: on,
            }))
          }
        />
        <PrefsToggleRow
          title={t("Dossier cloud synchronisé")}
          description={t(
            "Écrit dans un dossier déjà synchronisé par Google Drive / OneDrive. Aucun compte OAuth requis.",
          )}
          checked={state.allowSyncedFolder}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.destination.allowSyncedFolder", on, () => ({
              allowSyncedFolder: on,
            }))
          }
        />
        <label className="flex flex-col gap-1 py-2 text-[length:var(--a-text-sm)]">
          <span className="text-a-fg-muted">
            {t("Dossier synchronisé (chemin absolu)")}
          </span>
          <input
            className={softSelect}
            value={state.syncedFolderPath}
            disabled={busy || !state.allowSyncedFolder}
            placeholder="D:\\Google Drive\\AUTHORITY\\Sauvegardes"
            onChange={(e) =>
              setState({ ...state, syncedFolderPath: e.target.value })
            }
            onBlur={() => {
              void put(
                "backup.destination.syncedFolder.path",
                state.syncedFolderPath.trim(),
                () => ({ syncedFolderPath: state.syncedFolderPath.trim() }),
              );
            }}
          />
        </label>
        <PrefsToggleRow
          title={t("Disque externe")}
          description={t(
            "Chemin dédié sur le disque amovible ; disque absent → échec explicite.",
          )}
          checked={state.allowExternalDisk}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.destination.allowExternalDisk", on, () => ({
              allowExternalDisk: on,
            }))
          }
        />
        <label className="flex flex-col gap-1 py-2 text-[length:var(--a-text-sm)]">
          <span className="text-a-fg-muted">
            {t("Disque externe (chemin absolu)")}
          </span>
          <input
            className={softSelect}
            value={state.externalDiskPath}
            disabled={busy || !state.allowExternalDisk}
            placeholder="E:\\Sauvegardes\\AUTHORITY"
            onChange={(e) =>
              setState({ ...state, externalDiskPath: e.target.value })
            }
            onBlur={() => {
              void put(
                "backup.destination.externalDisk.path",
                state.externalDiskPath.trim(),
                () => ({ externalDiskPath: state.externalDiskPath.trim() }),
              );
            }}
          />
          <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            {t(
              "Laissez vide pour désactiver. Disque absent → échec explicite, rien n’est écrit ailleurs.",
            )}
          </span>
        </label>
        <PrefsToggleRow
          title={t("Alerter si le disque externe est absent")}
          checked={state.externalAlert}
          disabled={busy || !state.allowExternalDisk || !state.externalDiskPath.trim()}
          onCheckedChange={(on) =>
            void put(
              "backup.destination.externalDisk.alertOnMissing",
              on,
              () => ({ externalAlert: on }),
            )
          }
        />
      </div>

      <div className="space-y-1">
        <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
          {t("3. Quels dossiers")}
        </h3>
        <PrefsToggleRow
          title={t("Activer la sauvegarde de dossiers spécifiques")}
          description={t(
            "Archive compressée + empreinte SHA-256, vérifiée après écriture.",
          )}
          checked={state.specificEnabled}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.specificFolders.enabled", on, () => ({
              specificEnabled: on,
            }))
          }
        />
        <PrefsToggleRow
          title={t("Autoriser la sélection utilisateur")}
          checked={state.specificAllowUser}
          disabled={busy || !state.specificEnabled}
          onCheckedChange={(on) =>
            void put("backup.specificFolders.allowUserSelection", on, () => ({
              specificAllowUser: on,
            }))
          }
        />
        <PrefsToggleRow
          title={t("Vérifier après sauvegarde")}
          checked={state.specificVerify}
          disabled={busy || !state.specificEnabled}
          onCheckedChange={(on) =>
            void put("backup.specificFolders.verifyAfterBackup", on, () => ({
              specificVerify: on,
            }))
          }
        />
        <PrefsToggleRow
          title={t("Autoriser des dossiers hors sandbox")}
          description={t(
            "Uniquement les racines listées ci-dessous. La racine d’un disque (C:\\, D:\\) est refusée.",
          )}
          checked={state.allowOutsideSandbox}
          disabled={busy || !state.specificEnabled}
          onCheckedChange={(on) =>
            void put("backup.sources.allowOutsideSandbox", on, () => ({
              allowOutsideSandbox: on,
            }))
          }
        />
        <label className="flex flex-col gap-1 py-2 text-[length:var(--a-text-sm)]">
          <span className="text-a-fg-muted">
            {t("Racines autorisées (un chemin absolu par ligne)")}
          </span>
          <textarea
            className={`${softSelect} min-h-24`}
            value={state.allowedRootsText}
            disabled={
              busy || !state.specificEnabled || !state.allowOutsideSandbox
            }
            placeholder={"D:\\Comptabilité\nE:\\Archives"}
            onChange={(e) =>
              setState({ ...state, allowedRootsText: e.target.value })
            }
            onBlur={() => {
              const arr = linesToArray(state.allowedRootsText);
              void put("backup.sources.allowedRoots", arr, () => ({
                allowedRootsText: arr.join("\n"),
              }));
            }}
          />
          <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            {t("Maximum 20 racines. Chemins invalides ignorés.")}
          </span>
        </label>
        <details className="text-[length:var(--a-text-sm)]">
          <summary className="cursor-pointer py-2 text-a-fg-muted">
            {t("Planning avancé (ancien auto-backup)")}
          </summary>
          <PrefsToggleRow
            title={t("Auto dossiers (Tunis)")}
            description={t(
              "Utilisé seulement si la sauvegarde planifiée est désactivée.",
            )}
            checked={state.specificAutoEnabled}
            disabled={busy || !state.specificEnabled}
            onCheckedChange={(on) =>
              void put("backup.specificFolders.auto.enabled", on, () => ({
                specificAutoEnabled: on,
              }))
            }
          />
          {hourInput(
            "backup.specificFolders.auto.hourTunis",
            state.specificAutoHour,
            "specificAutoHour",
            t("Heure Tunis (dossiers)"),
            busy || !state.specificEnabled,
          )}
          <PrefsToggleRow
            title={t("Auto-backup système")}
            description={t("Configuration ou base de données (hors dossiers).")}
            checked={state.autoEnabled}
            disabled={busy}
            onCheckedChange={(on) =>
              void put("backup.autoBackup.enabled", on, () => ({
                autoEnabled: on,
              }))
            }
          />
          {hourInput(
            "backup.autoBackup.hourTunis",
            state.autoHour,
            "autoHour",
            t("Heure Tunis (système)"),
            busy,
          )}
          <label className="flex flex-col gap-1 py-2 text-[length:var(--a-text-sm)]">
            <span className="text-a-fg-muted">{t("Portée auto système")}</span>
            <select
              className={softSelect}
              value={state.autoScope}
              disabled={busy}
              onChange={(e) => {
                const scope = e.target.value as "CONFIGURATION" | "DATABASE";
                void put("backup.autoBackup.scope", scope, () => ({
                  autoScope: scope,
                }));
              }}
            >
              <option value="DATABASE">DATABASE</option>
              <option value="CONFIGURATION">CONFIGURATION</option>
            </select>
          </label>
        </details>
      </div>

      <div className="space-y-1">
        <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
          {t("4. Rétention")}
        </h3>
        <PrefsToggleRow
          title={t("Activer la rétention")}
          description={t(
            "Supprime les sauvegardes hors fenêtre, fichiers d’archive compris.",
          )}
          checked={state.retentionEnabled}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.retention.enabled", on, () => ({
              retentionEnabled: on,
            }))
          }
        />
        <PrefsToggleRow
          title={t("Ne jamais purger les verrouillées")}
          checked={state.lockedNeverDelete}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.retention.lockedNeverDelete", on, () => ({
              lockedNeverDelete: on,
            }))
          }
        />
        <label className="flex flex-col gap-1 py-2 text-[length:var(--a-text-sm)]">
          <span className="text-a-fg-muted">{t("Jours de conservation")}</span>
          <input
            type="number"
            min={1}
            max={3650}
            className={softSelect}
            value={state.keepDays}
            disabled={busy}
            onChange={(e) =>
              setState({ ...state, keepDays: e.target.value })
            }
            onBlur={() => {
              const n = Number(state.keepDays);
              if (!Number.isInteger(n) || n < 1 || n > 3650) return;
              void put("backup.retention.keepDays", n, () => ({
                keepDays: String(n),
              }));
            }}
          />
        </label>
        <PrefsToggleRow
          title={t("Planning rétention Tunis")}
          checked={state.scheduleEnabled}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.schedule.enabled", on, () => ({
              scheduleEnabled: on,
            }))
          }
        />
        {hourInput(
          "backup.schedule.hourTunis",
          state.scheduleHour,
          "scheduleHour",
          t("Heure Tunis (rétention)"),
          busy,
        )}
      </div>

      <div className="space-y-1">
        <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
          {t("Sécurité restore")}
        </h3>
        <PrefsToggleRow
          title={t("Safety backup avant apply")}
          description={t("Crée un dump DATABASE avant apply restore.")}
          checked={state.safetyRequired}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.restore.safetyBackup.required", on, () => ({
              safetyRequired: on,
            }))
          }
        />
        <PrefsToggleRow
          title={t("Snapshot pré-action Repair")}
          checked={state.preAction}
          disabled={busy}
          onCheckedChange={(on) =>
            void put("backup.preActionSnapshot.enabled", on, () => ({
              preAction: on,
            }))
          }
        />
      </div>

      <AButton
        type="button"
        variant="secondary"
        disabled={busy}
        onClick={() => void load()}
      >
        {t("Actualiser")}
      </AButton>
    </section>
  );
}

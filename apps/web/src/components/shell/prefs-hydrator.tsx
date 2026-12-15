"use client";

import { useEffect } from "react";
import { fetchEffectiveSettings, putUserSetting } from "@/lib/settings";
import {
  OPS_VISIBILITY_DEFAULTS,
  OPS_VISIBILITY_KEYS,
  parseHiddenFeatures,
  parseHiddenModules,
  parsePatchDisplayRules,
  parsePatchIntensity,
  parsePatchPreset,
} from "@/lib/ops-visibility";
import {
  usePrefsStore,
  type Density,
  type SurfaceMode,
} from "@/stores/prefs-store";
import type { NotifSoundVariant } from "@/lib/notification-prefs";
import { useLocaleStore } from "@/stores/locale-store";

const LEGACY_DENSITY_KEY = "authority-density";
const OPS_UNLOCK_KEY = "ops.unlock_code";

/** Lot D — remaining poste prefs persisted per user (server authority). */
const REMOTE_PREF_KEYS = {
  surface: "ui.surface",
  notifSound: "ui.notif_sound",
  smartActions: "ui.smart_actions",
  sidebarCollapse: "ui.sidebar_collapse_sec",
  sseBanner: "ui.sse_banner",
  jobAlerts: "ui.job_alerts",
} as const;

const SURFACES: readonly SurfaceMode[] = ["glass", "solid", "minimal"];
const SOUND_VARIANTS: readonly NotifSoundVariant[] = ["soft", "pulse", "chime"];

function remoteSnapshot(): Record<string, unknown> {
  const s = usePrefsStore.getState();
  return {
    [REMOTE_PREF_KEYS.surface]: s.surfaceMode,
    [REMOTE_PREF_KEYS.notifSound]: {
      enabled: s.notifSoundEnabled,
      volume: s.notifSoundVolume,
      variant: s.notifSoundVariant,
      anim: s.notifAnimEnabled,
    },
    [REMOTE_PREF_KEYS.smartActions]: s.smartActionIds,
    [REMOTE_PREF_KEYS.sidebarCollapse]: s.sidebarAutoCollapseSec,
    [REMOTE_PREF_KEYS.sseBanner]: s.showSseBanner,
    [REMOTE_PREF_KEYS.jobAlerts]: s.jobAlerts,
  };
}

function startRemotePrefSync(): () => void {
  const last = remoteSnapshot();
  const pending = new Set<string>();
  let timer: number | null = null;

  const flush = () => {
    timer = null;
    for (const key of pending) void putUserSetting(key, last[key]);
    pending.clear();
  };

  const unsubscribe = usePrefsStore.subscribe(() => {
    const next = remoteSnapshot();
    for (const key of Object.keys(next)) {
      if (JSON.stringify(next[key]) === JSON.stringify(last[key])) continue;
      last[key] = next[key];
      pending.add(key);
    }
    if (pending.size === 0) return;
    if (timer == null) timer = window.setTimeout(flush, 700);
  });

  return () => {
    unsubscribe();
    if (timer != null) {
      window.clearTimeout(timer);
      if (pending.size > 0) flush();
    }
  };
}

function asVolume(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return fallback;
}

/** Apply density/surface; hydrate ops + chrome from effective (ROLE→USER, D203 12C). */
export function PrefsHydrator() {
  useEffect(() => {
    const legacy = localStorage.getItem(LEGACY_DENSITY_KEY);
    if (
      legacy === "compact" ||
      legacy === "comfortable" ||
      legacy === "spacious"
    ) {
      usePrefsStore.getState().setDensity(legacy);
      localStorage.removeItem(LEGACY_DENSITY_KEY);
    } else {
      const { density, applyDensityToDom } = usePrefsStore.getState();
      applyDensityToDom(density);
    }
    const { surfaceMode, applySurfaceToDom } = usePrefsStore.getState();
    applySurfaceToDom(surfaceMode);
    const { theme, applyThemeToDom } = usePrefsStore.getState();
    applyThemeToDom(theme);
    // Keep the native AUTHORITY X window on the same theme as the ERP.
    const bridge = (
      window as Window & {
        electronAPI?: {
          authorityX?: { setTheme?: (theme: "dark" | "light") => void };
        };
      }
    ).electronAPI?.authorityX;
    const pushTheme = (value: "dark" | "light") => {
      try {
        bridge?.setTheme?.(value);
      } catch {
        /* bridge optional (browser preview) */
      }
    };
    pushTheme(theme);
    const stopThemeSync = usePrefsStore.subscribe((state, previous) => {
      if (state.theme !== previous.theme) pushTheme(state.theme);
    });
    const { locale, applyLocaleToDom } = useLocaleStore.getState();
    applyLocaleToDom(locale);

    let stopSync: (() => void) | null = null;
    void (async () => {
      const res = await fetchEffectiveSettings();
      if (!res.ok) {
        stopSync = startRemotePrefSync();
        return;
      }
      const byKey = new Map(
        res.data.settings.map((s) => [s.key, s.value] as const),
      );
      // Only an explicit USER preference may override the local device value —
      // company/system defaults must not reset theme or language per browser.
      const userKeys = new Set(
        res.data.settings.filter((s) => s.source === "USER").map((s) => s.key),
      );
      const unlock = byKey.get(OPS_UNLOCK_KEY);
      if (typeof unlock === "string" && unlock.replace(/\D/g, "").length >= 4) {
        usePrefsStore.getState().setOpsUnlockCode(unlock);
      }

      const densityVal = byKey.get("ui.density");
      if (
        densityVal === "compact" ||
        densityVal === "comfortable" ||
        densityVal === "spacious"
      ) {
        usePrefsStore.getState().setDensity(densityVal as Density);
      }

      if (userKeys.has("ui.theme")) {
        const themeVal = byKey.get("ui.theme");
        if (themeVal === "light" || themeVal === "dark") {
          usePrefsStore.getState().setTheme(themeVal);
        }
      }

      if (userKeys.has("ui.locale")) {
        const localeVal = byKey.get("ui.locale");
        if (localeVal === "fr-TN" || localeVal === "fr") {
          useLocaleStore.getState().setLocale("fr");
        } else if (localeVal === "it-IT" || localeVal === "it") {
          useLocaleStore.getState().setLocale("it");
        }
      }

      const surfaceVal = byKey.get(REMOTE_PREF_KEYS.surface);
      if (
        userKeys.has(REMOTE_PREF_KEYS.surface) &&
        SURFACES.includes(surfaceVal as SurfaceMode)
      ) {
        usePrefsStore.getState().setSurfaceMode(surfaceVal as SurfaceMode);
      }

      const soundVal = byKey.get(REMOTE_PREF_KEYS.notifSound);
      if (
        userKeys.has(REMOTE_PREF_KEYS.notifSound) &&
        soundVal != null &&
        typeof soundVal === "object"
      ) {
        const sound = soundVal as Record<string, unknown>;
        const prefs = usePrefsStore.getState();
        prefs.setNotifSoundEnabled(
          asBool(sound.enabled, prefs.notifSoundEnabled),
        );
        prefs.setNotifSoundVolume(
          asVolume(sound.volume, prefs.notifSoundVolume),
        );
        if (SOUND_VARIANTS.includes(sound.variant as NotifSoundVariant)) {
          prefs.setNotifSoundVariant(sound.variant as NotifSoundVariant);
        }
        prefs.setNotifAnimEnabled(asBool(sound.anim, prefs.notifAnimEnabled));
      }

      const smartVal = byKey.get(REMOTE_PREF_KEYS.smartActions);
      if (
        userKeys.has(REMOTE_PREF_KEYS.smartActions) &&
        Array.isArray(smartVal)
      ) {
        usePrefsStore
          .getState()
          .setSmartActionIds(
            smartVal.filter((id): id is string => typeof id === "string"),
          );
      }

      const collapseVal = byKey.get(REMOTE_PREF_KEYS.sidebarCollapse);
      if (
        userKeys.has(REMOTE_PREF_KEYS.sidebarCollapse) &&
        typeof collapseVal === "number" &&
        Number.isFinite(collapseVal)
      ) {
        usePrefsStore.getState().setSidebarAutoCollapseSec(collapseVal);
      }

      const sseBannerVal = byKey.get(REMOTE_PREF_KEYS.sseBanner);
      if (userKeys.has(REMOTE_PREF_KEYS.sseBanner)) {
        usePrefsStore
          .getState()
          .setShowSseBanner(
            asBool(sseBannerVal, usePrefsStore.getState().showSseBanner),
          );
      }

      const jobAlertsVal = byKey.get(REMOTE_PREF_KEYS.jobAlerts);
      if (userKeys.has(REMOTE_PREF_KEYS.jobAlerts)) {
        usePrefsStore
          .getState()
          .setJobAlerts(
            asBool(jobAlertsVal, usePrefsStore.getState().jobAlerts),
          );
      }

      const cur = usePrefsStore.getState().opsVisibility;
      usePrefsStore.getState().setOpsVisibility({
        ...OPS_VISIBILITY_DEFAULTS,
        ghostHideDelivery: asBool(
          byKey.get(OPS_VISIBILITY_KEYS.ghostHideDelivery),
          cur.ghostHideDelivery,
        ),
        patchHideDelivery: asBool(
          byKey.get(OPS_VISIBILITY_KEYS.patchHideDelivery),
          cur.patchHideDelivery,
        ),
        patchAccountingPartial: asBool(
          byKey.get(OPS_VISIBILITY_KEYS.patchAccountingPartial),
          cur.patchAccountingPartial,
        ),
        ghostAccountingPartial: asBool(
          byKey.get(OPS_VISIBILITY_KEYS.ghostAccountingPartial),
          cur.ghostAccountingPartial,
        ),
        patchAccountingPreset: parsePatchPreset(
          byKey.get(OPS_VISIBILITY_KEYS.patchAccountingPreset),
        ),
        patchAccountingIntensity: parsePatchIntensity(
          byKey.get(OPS_VISIBILITY_KEYS.patchAccountingIntensity),
          cur.patchAccountingIntensity,
        ),
        patchDisplayRules: parsePatchDisplayRules(
          byKey.get(OPS_VISIBILITY_KEYS.patchDisplayRules),
        ),
        ghostHiddenFeatures: parseHiddenFeatures(
          byKey.get(OPS_VISIBILITY_KEYS.ghostHiddenFeatures),
        ),
        ghostHiddenModules: parseHiddenModules(
          byKey.get(OPS_VISIBILITY_KEYS.ghostHiddenModules),
        ),
      });
      stopSync = startRemotePrefSync();
    })();
    return () => {
      stopThemeSync();
      stopSync?.();
    };
  }, []);

  return null;
}

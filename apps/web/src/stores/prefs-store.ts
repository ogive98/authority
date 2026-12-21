"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  OPS_VISIBILITY_DEFAULTS,
  type OpsVisibilityPrefs,
} from "@/lib/ops-visibility";
import {
  defaultMutedMap,
  mergeMutedMap,
  type NotifMutedMap,
  type NotifSoundVariant,
  type NotifSourceKey,
} from "@/lib/notification-prefs";

export type Density = "comfortable" | "compact" | "spacious";
export type SurfaceMode = "glass" | "solid" | "minimal";
export type ThemeMode = "dark" | "light";
export type Palette = "spectrum" | "citrus" | "lagoon" | "berry";

export const PALETTES: { id: Palette; label: string }[] = [
  { id: "spectrum", label: "Spectrum" },
  { id: "citrus", label: "Citrus" },
  { id: "lagoon", label: "Lagoon" },
  { id: "berry", label: "Berry" },
];

/** Max pinned Smart Actions in the right dock (user picks in Préférences). */
export const SMART_ACTIONS_MAX = 5;

type PrefsState = {
  theme: ThemeMode;
  palette: Palette;
  density: Density;
  surfaceMode: SurfaceMode;
  showSseBanner: boolean;
  jobAlerts: boolean;
  sidebarAutoCollapseSec: number;
  opsUnlockCode: string;
  opsVisibility: OpsVisibilityPrefs;
  /** D249 — mute per source (hidden + no sound). */
  notifMuted: NotifMutedMap;
  notifSoundEnabled: boolean;
  notifSoundVolume: number;
  notifSoundVariant: NotifSoundVariant;
  notifAnimEnabled: boolean;
  /**
   * Pinned Smart Actions — keys `moduleKey/featureId` (max 5).
   * Empty → dock falls back to registry ranking.
   */
  smartActionIds: string[];
  setTheme: (t: ThemeMode) => void;
  setPalette: (p: Palette) => void;
  setDensity: (d: Density) => void;
  setSurfaceMode: (m: SurfaceMode) => void;
  setShowSseBanner: (v: boolean) => void;
  setJobAlerts: (v: boolean) => void;
  setSidebarAutoCollapseSec: (sec: number) => void;
  setOpsUnlockCode: (code: string) => void;
  setOpsVisibility: (v: Partial<OpsVisibilityPrefs>) => void;
  setNotifMuted: (source: NotifSourceKey, muted: boolean) => void;
  setNotifMutedAll: (muted: boolean) => void;
  setNotifSoundEnabled: (v: boolean) => void;
  setNotifSoundVolume: (v: number) => void;
  setNotifSoundVariant: (v: NotifSoundVariant) => void;
  setNotifAnimEnabled: (v: boolean) => void;
  setSmartActionIds: (ids: string[]) => void;
  toggleSmartActionId: (id: string) => void;
  applyThemeToDom: (t: ThemeMode) => void;
  applyPaletteToDom: (p: Palette) => void;
  applyDensityToDom: (d: Density) => void;
  applySurfaceToDom: (m: SurfaceMode) => void;
};

function writeThemeAttr(t: ThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", t);
}

function writePaletteAttr(p: Palette) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-palette", p);
}

function writeDensityAttr(d: Density) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-density", d);
}

function writeSurfaceAttr(m: SurfaceMode) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-surface", m);
}

export const usePrefsStore = create<PrefsState>()(
  persist(
    (set) => ({
      theme: "light",
      palette: "spectrum",
      density: "comfortable",
      surfaceMode: "glass",
      showSseBanner: true,
      jobAlerts: true,
      sidebarAutoCollapseSec: 10,
      opsUnlockCode: "3141",
      opsVisibility: { ...OPS_VISIBILITY_DEFAULTS },
      notifMuted: defaultMutedMap(),
      notifSoundEnabled: true,
      notifSoundVolume: 0.45,
      notifSoundVariant: "pulse",
      notifAnimEnabled: true,
      smartActionIds: [],
      setTheme: (theme) => {
        writeThemeAttr(theme);
        set({ theme });
      },
      setPalette: (palette) => {
        writePaletteAttr(palette);
        set({ palette });
      },
      setDensity: (density) => {
        writeDensityAttr(density);
        set({ density });
      },
      setSurfaceMode: (surfaceMode) => {
        writeSurfaceAttr(surfaceMode);
        set({ surfaceMode });
      },
      setShowSseBanner: (showSseBanner) => set({ showSseBanner }),
      setJobAlerts: (jobAlerts) => set({ jobAlerts }),
      setSidebarAutoCollapseSec: (sidebarAutoCollapseSec) =>
        set({
          sidebarAutoCollapseSec: Math.max(
            0,
            Math.min(120, Math.round(sidebarAutoCollapseSec)),
          ),
        }),
      setOpsUnlockCode: (opsUnlockCode) => {
        const cleaned = opsUnlockCode.replace(/\D/g, "").slice(0, 12);
        if (cleaned.length < 4) return;
        set({ opsUnlockCode: cleaned });
      },
      setOpsVisibility: (partial) =>
        set((s) => ({
          opsVisibility: { ...s.opsVisibility, ...partial },
        })),
      setNotifMuted: (source, muted) =>
        set((s) => ({
          notifMuted: { ...s.notifMuted, [source]: muted },
        })),
      setNotifMutedAll: (muted) =>
        set({
          notifMuted: Object.fromEntries(
            Object.keys(defaultMutedMap()).map((k) => [k, muted]),
          ) as NotifMutedMap,
        }),
      setNotifSoundEnabled: (notifSoundEnabled) => set({ notifSoundEnabled }),
      setNotifSoundVolume: (notifSoundVolume) =>
        set({
          notifSoundVolume: Math.max(0, Math.min(1, notifSoundVolume)),
        }),
      setNotifSoundVariant: (notifSoundVariant) => set({ notifSoundVariant }),
      setNotifAnimEnabled: (notifAnimEnabled) => set({ notifAnimEnabled }),
      setSmartActionIds: (ids) =>
        set({
          smartActionIds: [...new Set(ids)].slice(0, SMART_ACTIONS_MAX),
        }),
      toggleSmartActionId: (id) =>
        set((s) => {
          const has = s.smartActionIds.includes(id);
          if (has) {
            return {
              smartActionIds: s.smartActionIds.filter((x) => x !== id),
            };
          }
          if (s.smartActionIds.length >= SMART_ACTIONS_MAX) return s;
          return { smartActionIds: [...s.smartActionIds, id] };
        }),
      applyThemeToDom: writeThemeAttr,
      applyPaletteToDom: writePaletteAttr,
      applyDensityToDom: writeDensityAttr,
      applySurfaceToDom: writeSurfaceAttr,
    }),
    {
      name: "authority-prefs",
      version: 5,
      migrate: (persisted, version) => {
        const s = (persisted ?? {}) as Partial<PrefsState>;
        // v2 (phase 2 refonte) — « solid » devient « glass » par défaut.
        if (version < 2 && s.surfaceMode !== "minimal") {
          s.surfaceMode = "glass";
        }
        // v3 (révision 4 « Orvion verre ») — le sombre n'était que l'ancien défaut.
        if (version < 3 && s.theme === "dark") {
          s.theme = "light";
        }
        // v4 (Spectra) — palette de couleurs, « spectrum » par défaut.
        if (version < 4) {
          s.palette = "spectrum";
        }
        // v5 — Livraison visible par défaut (masquage GHOST/PATCH opt-in).
        if (version < 5 && s.opsVisibility) {
          s.opsVisibility = {
            ...s.opsVisibility,
            ghostHideDelivery: false,
            patchHideDelivery: false,
          };
        }
        return s as PrefsState;
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          if (state.theme !== "light" && state.theme !== "dark") {
            state.theme = "light";
          }
          writeThemeAttr(state.theme);
        }
        if (state) {
          const p = state.palette as string;
          if (
            p !== "spectrum" &&
            p !== "citrus" &&
            p !== "lagoon" &&
            p !== "berry"
          ) {
            state.palette = "spectrum";
          }
          writePaletteAttr(state.palette);
        }
        if (state?.density) writeDensityAttr(state.density);
        if (state) {
          // Legacy Ghost/Patch → verre ; « solid » historique → verre (phase 2).
          const legacySurface = state.surfaceMode as string;
          if (
            legacySurface !== "glass" &&
            legacySurface !== "solid" &&
            legacySurface !== "minimal"
          ) {
            state.surfaceMode = "glass";
          }
          writeSurfaceAttr(state.surfaceMode);
        }
        if (state?.opsVisibility) {
          state.opsVisibility = {
            ...OPS_VISIBILITY_DEFAULTS,
            ...state.opsVisibility,
          };
        }
        if (state) {
          state.notifMuted = mergeMutedMap(state.notifMuted);
          if (typeof state.notifSoundEnabled !== "boolean") {
            state.notifSoundEnabled = true;
          }
          if (typeof state.notifSoundVolume !== "number") {
            state.notifSoundVolume = 0.45;
          }
          if (
            state.notifSoundVariant !== "soft" &&
            state.notifSoundVariant !== "pulse" &&
            state.notifSoundVariant !== "chime"
          ) {
            state.notifSoundVariant = "pulse";
          }
          if (typeof state.notifAnimEnabled !== "boolean") {
            state.notifAnimEnabled = true;
          }
          if (!Array.isArray(state.smartActionIds)) {
            state.smartActionIds = [];
          } else {
            state.smartActionIds = [...new Set(state.smartActionIds)].slice(
              0,
              SMART_ACTIONS_MAX,
            );
          }
        }
      },
    },
  ),
);

"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

type DockTab = "actions" | "widgets";

type ShellState = {
  mobileNavOpen: boolean;
  selectedModuleId: string;
  patchEnabled: boolean;
  /** GHOST MODE — 3rd ops mode (D162); exit via calculator unlock code. */
  ghostEnabled: boolean;
  paletteOpen: boolean;
  dockCollapsed: boolean;
  dockMobileOpen: boolean;
  /** Rail gauche replié (238 → 62 px, Constitution UI-D-052). */
  railCollapsed: boolean;
  /** Onglet actif du rail droit : Actions ou Widgets (Constitution UI-D-052). */
  dockTab: DockTab;
  setMobileNavOpen: (v: boolean) => void;
  setSelectedModuleId: (id: string) => void;
  /** Enter-only from chrome icons (cannot toggle off here). */
  enterPatch: () => void;
  enterGhost: () => void;
  setPatchEnabled: (v: boolean) => void;
  setGhostEnabled: (v: boolean) => void;
  /** Clear all ops modes after valid calculator unlock. */
  clearOpsModes: () => void;
  anyOpsMode: () => boolean;
  setPaletteOpen: (v: boolean) => void;
  setDockCollapsed: (v: boolean) => void;
  setDockMobileOpen: (v: boolean) => void;
  setRailCollapsed: (v: boolean) => void;
  setDockTab: (v: DockTab) => void;
};

export const useShellStore = create<ShellState>()(
  persist(
    (set, get) => ({
      mobileNavOpen: false,
      selectedModuleId: "home",
      patchEnabled: false,
      ghostEnabled: true,
      paletteOpen: false,
      dockCollapsed: false,
      dockMobileOpen: false,
      railCollapsed: false,
      dockTab: "actions",
      setMobileNavOpen: (v) => set({ mobileNavOpen: v }),
      setSelectedModuleId: (id) => set({ selectedModuleId: id }),
      enterPatch: () => set({ patchEnabled: true }),
      enterGhost: () => set({ ghostEnabled: true }),
      setPatchEnabled: (v) => set({ patchEnabled: v }),
      setGhostEnabled: (v) => set({ ghostEnabled: v }),
      clearOpsModes: () =>
        set({
          patchEnabled: false,
          ghostEnabled: false,
        }),
      anyOpsMode: () => {
        const s = get();
        return s.patchEnabled || s.ghostEnabled;
      },
      setPaletteOpen: (v) => set({ paletteOpen: v }),
      setDockCollapsed: (v) => set({ dockCollapsed: v }),
      setDockMobileOpen: (v) => set({ dockMobileOpen: v }),
      setRailCollapsed: (v) => set({ railCollapsed: v }),
      setDockTab: (v) => set({ dockTab: v }),
    }),
    {
      name: "authority-shell",
      partialize: (s) => ({
        selectedModuleId: s.selectedModuleId,
        dockCollapsed: s.dockCollapsed,
        railCollapsed: s.railCollapsed,
        dockTab: s.dockTab,
      }),
      // AUTHORITY must always boot in GHOST mode; unlocking during a session
      // only holds until the next launch.
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<ShellState>),
        ghostEnabled: true,
        patchEnabled: false,
      }),
    },
  ),
);

"use client";

import { DotField } from "@/components/brand/dot-field";

/**
 * Fond d'écran du mode nuit — même ciel que l'écran d'authentification
 * (surface sombre, points, constellations, comète, vignette) et flou aux coins.
 */
export function ShellBackdrop() {
  return (
    <div
      aria-hidden
      data-theme="dark"
      className="a-shell-backdrop pointer-events-none absolute inset-0 z-0 select-none overflow-hidden"
    >
      <DotField fillParent constellations comet />
      <div className="a-shell-corner-blur absolute inset-0 z-[4]" />
    </div>
  );
}

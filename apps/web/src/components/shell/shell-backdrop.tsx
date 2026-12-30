"use client";

import { DotField } from "@/components/brand/dot-field";

/**
 * Fond d'écran du mode nuit — surface sombre, grille de points statique et
 * flou aux coins. Aucune couche animée (constellations, comète, poussière)
 * pour éviter tout flash coloré au-dessus des cartes.
 */
export function ShellBackdrop() {
  return (
    <div
      aria-hidden
      data-theme="dark"
      className="a-shell-backdrop pointer-events-none absolute inset-0 z-0 select-none overflow-hidden"
    >
      <DotField fillParent />
      <div className="a-shell-corner-blur absolute inset-0 z-[4]" />
    </div>
  );
}

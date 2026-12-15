"use client";

import { cn } from "@/lib/utils";
import { CometTrail } from "@/components/brand/comet-trail";
import { ConstellationField } from "@/components/brand/constellation-field";

type DotFieldProps = {
  className?: string;
  /** Remplit le conteneur parent (au lieu de fixer le viewport). */
  fillParent?: boolean;
  /** Ajoute des constellations réelles tirées au hasard à chaque chargement. */
  constellations?: boolean;
  /** Ajoute une comète périodique indépendante du curseur. */
  comet?: boolean;
  /** Graine partagée avec l'écran de démarrage pour un ciel identique. */
  seed?: number;
  /** Désactive le fondu d'apparition (le ciel était déjà visible). */
  instant?: boolean;
};

/**
 * Fond de points statique. Les constellations et la comète sont des couches
 * canvas indépendantes : aucune agitation, aucun halo lumineux en boule.
 */
export function DotField({
  className,
  fillParent = false,
  constellations = false,
  comet = false,
  seed,
  instant = false,
}: DotFieldProps) {
  return (
    <div
      aria-hidden
      className={cn(
        fillParent
          ? "pointer-events-none absolute inset-0 z-0 select-none overflow-hidden"
          : "pointer-events-none fixed inset-0 -z-10 select-none overflow-hidden",
        className,
      )}
    >
      {constellations ? (
        <ConstellationField
          tone="dark"
          seed={seed}
          instant={instant}
          className="z-[1]"
        />
      ) : (
        <div className="a-dot-grid absolute inset-0" />
      )}
      <div className="a-grid-vignette absolute inset-0 z-[2]" />
      {comet ? (
        <CometTrail tone="dark" seed={seed} className="a-comet z-[3]" />
      ) : null}
    </div>
  );
}

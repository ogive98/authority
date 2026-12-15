import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Intro de marque — écran vide, la barre surgit du bas, puis chaque logo
 * sort de la barre vers son côté (AUTHORITY vers la droite, Fattorie
 * Covelli vers la gauche) et dérive doucement.
 * Purement décoratif : le contenu reste lisible sans animation.
 */
export function BrandReveal({
  left,
  right,
  caption,
  instant = false,
  className,
}: {
  left: ReactNode;
  right: ReactNode;
  caption?: ReactNode;
  /** Affiche directement l'état final (écran de démarrage déjà joué). */
  instant?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "a-brand-reveal",
        instant && "a-brand-reveal--instant",
        className,
      )}
    >
      <div className="a-brand-reveal__row">
        <span className="a-brand-reveal__bar" aria-hidden />
        <div className="a-brand-reveal__side a-brand-reveal__side--left">
          <span className="a-brand-reveal__inner a-brand-reveal__inner--left">
            {left}
          </span>
        </div>
        <div className="a-brand-reveal__side a-brand-reveal__side--right">
          <span className="a-brand-reveal__inner a-brand-reveal__inner--right">
            {right}
          </span>
        </div>
      </div>
      {caption ? (
        <div className="a-brand-reveal__caption">{caption}</div>
      ) : null}
    </div>
  );
}

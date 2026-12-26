import { cn } from "@/lib/utils";

export type AKpiCardProps = {
  label: string;
  value: string;
  delta?: string;
  deltaTone?: "success" | "warning" | "danger" | "neutral";
  /** Field ACL: hide the numeric value (wage / protected amount). */
  masked?: boolean;
  /** Donnée indisponible (module inactif, permission, erreur) — jamais de chiffre inventé. */
  unavailable?: boolean;
  /** `hero` — tuile mise en avant (accueil / détail), mêmes garanties tabulaires. */
  variant?: "default" | "hero";
  className?: string;
};

/** KPI strip — D294 opaque card; amounts mono tabular, jamais coupés ni repliés. */
export function AKpiCard({
  label,
  value,
  delta,
  deltaTone = "neutral",
  masked = false,
  unavailable = false,
  variant = "default",
  className,
}: AKpiCardProps) {
  const tone =
    deltaTone === "success"
      ? "text-a-success-fg"
      : deltaTone === "warning"
        ? "text-a-warning-fg"
        : deltaTone === "danger"
          ? "text-a-danger-fg"
          : "text-a-fg-muted";

  const display = masked ? "••••" : unavailable ? "—" : value;

  return (
    <article
      className={cn(
        "a-card a-kpi-card relative min-w-0 overflow-hidden rounded-[var(--a-radius-md)] p-[var(--a-space-5)]",
        variant === "hero" &&
          "a-glass-tile rounded-[var(--a-radius-lg)] p-[var(--a-space-6)]",
        className,
      )}
      data-kpi-variant={variant}
      data-constitution=""
      aria-label={
        masked
          ? `${label} masqué`
          : unavailable
            ? `${label} indisponible`
            : undefined
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5">
        <p className="min-w-0 break-words text-[length:var(--a-text-sm)] font-medium text-a-fg-muted">
          {label}
        </p>
        {delta && !unavailable ? (
          <span
            className={cn(
              "a-mono ml-auto shrink-0 whitespace-nowrap text-[length:var(--a-text-xs)] font-medium",
              tone,
            )}
          >
            {delta}
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          "a-kpi-value a-mono a-tabular mt-2 whitespace-nowrap font-medium tracking-tight",
          masked || unavailable ? "text-a-fg-subtle" : "text-a-fg",
        )}
      >
        {display}
      </p>
    </article>
  );
}

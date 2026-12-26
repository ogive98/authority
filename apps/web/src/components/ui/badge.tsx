import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** Pastel status badges — tight radius (D228), not pill chrome. */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-[var(--a-radius-sm)] border border-transparent px-2 py-0.5 text-[length:var(--a-text-xs)] font-medium",
  {
    variants: {
      tone: {
        neutral: "bg-a-surface-3 text-a-fg-muted",
        accent: "bg-a-accent-muted text-a-accent",
        success: "bg-a-success-soft text-a-success-fg",
        warning: "bg-a-warning-soft text-a-warning-fg",
        danger: "bg-a-danger-soft text-a-danger-fg",
        info: "bg-a-info-soft text-a-info-fg",
        spectre: "bg-a-spectre-muted text-a-spectre-fg",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

export type BadgeProps = React.HTMLAttributes<HTMLSpanElement> &
  VariantProps<typeof badgeVariants> & {
    /** Icône Lucide précédant le libellé (texte + icône, jamais la couleur seule). */
    icon?: React.ReactNode;
  };

export function Badge({ className, tone, icon, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(badgeVariants({ tone }), "a-badge", className)}
      data-constitution=""
      data-tone={tone ?? "neutral"}
      {...props}
    >
      {icon ? (
        <span className="inline-flex shrink-0 items-center" aria-hidden>
          {icon}
        </span>
      ) : null}
      {children}
    </span>
  );
}

export { badgeVariants };

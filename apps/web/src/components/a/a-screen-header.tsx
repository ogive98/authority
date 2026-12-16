"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { localizeUiString } from "@/lib/i18n/route-labels";
import { useLocaleStore } from "@/stores/locale-store";
import { iconForFeature } from "@/components/shell/module-icons";

export type AScreenHeaderProps = {
  breadcrumb?: ReactNode;
  kicker?: string;
  title: string;
  description?: ReactNode;
  /** Icône du titre ; résolue automatiquement depuis la route/kicker/titre. */
  icon?: LucideIcon;
  /** @deprecated Prefer `primary` + `more` (D225). Still supported. */
  actions?: ReactNode;
  /** Single page-level primary action (right). */
  primary?: ReactNode;
  /** Overflow / secondary cluster (right of primary). */
  more?: ReactNode;
  /** Optional status chip near title row right before actions. */
  status?: ReactNode;
  sticky?: boolean;
};

/** D294 page title — tous les titres d'écran bleus, agrandis, avec icône nue. */
export function AScreenHeader({
  breadcrumb,
  kicker,
  title,
  description,
  icon,
  actions,
  primary,
  more,
  status,
  sticky = false,
}: AScreenHeaderProps) {
  const locale = useLocaleStore((s) => s.locale);
  const pathname = usePathname() ?? "";
  const kickerL = localizeUiString(kicker, locale);
  const titleL = localizeUiString(title, locale) ?? title;
  const Icon = icon ?? iconForFeature(`${pathname} ${kickerL ?? kicker ?? ""}`, titleL);

  const right =
    primary || more || status || actions ? (
      <div className="flex flex-wrap items-center justify-end gap-2">
        {status}
        {primary}
        {more}
        {!primary && !more ? actions : null}
      </div>
    ) : null;

  return (
    <header
      className={cn(
        "flex flex-col gap-3 px-6 pb-3 pt-5 md:px-8",
        sticky &&
          "sticky top-12 z-[var(--a-z-sticky)] bg-a-surface-1",
      )}
    >
      {breadcrumb ? (
        <div className="text-[12px] text-a-fg-muted">{breadcrumb}</div>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {kickerL ? (
            <p
              suppressHydrationWarning
              className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[color:var(--a-title-blue)]"
            >
              {kickerL}
            </p>
          ) : null}
          <div className={cn("flex items-center gap-2.5", kickerL && "mt-1")}>
            <Icon
              className="h-6 w-6 shrink-0 text-[color:var(--a-title-blue)] sm:h-7 sm:w-7"
              strokeWidth={1.75}
              aria-hidden
            />
            <h1
              suppressHydrationWarning
              className="text-[length:var(--a-title-size)] font-semibold leading-tight tracking-[-0.03em] text-[color:var(--a-title-blue)]"
            >
              {titleL}
            </h1>
          </div>
          {description ? (
            <p
              suppressHydrationWarning
              className="mt-1.5 max-w-2xl text-[length:var(--a-text-sm)] text-a-fg-muted"
            >
              {description}
            </p>
          ) : null}
        </div>
        {right}
      </div>
    </header>
  );
}

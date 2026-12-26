"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { localizeUiString } from "@/lib/i18n/route-labels";
import { useHydratedLocale } from "@/stores/locale-store";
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
  /**
   * Constitution (SCREENS.md A/B) : une seule ligne de 56 px — titre + actions.
   * Kicker et description ne sont pas rendus ; le fil d'Ariane du shell et la
   * ligne de pagination portent le contexte et le compte.
   */
  compact?: boolean;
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
  compact = false,
}: AScreenHeaderProps) {
  const locale = useHydratedLocale();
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

  if (compact) {
    return (
      <header
        data-constitution=""
        data-pagehead="compact"
        className={cn(
          "a-screen-header flex shrink-0 items-center justify-between gap-4",
          sticky && "sticky top-0 z-[var(--a-z-sticky)]",
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Icon
            className="h-5 w-5 shrink-0 text-[color:var(--a-title-icon)]"
            aria-hidden
          />
          <h1
            suppressHydrationWarning
            className="a-screen-title truncate text-[length:var(--a-title-size)] font-semibold text-[color:var(--a-title-blue)]"
          >
            {titleL}
          </h1>
          {status}
        </div>
        {primary || more || actions ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {primary}
            {more}
            {!primary && !more ? actions : null}
          </div>
        ) : null}
      </header>
    );
  }

  return (
    <header
      data-constitution=""
      className={cn(
        "flex flex-col gap-3 px-6 pb-3 pt-5 md:px-8",
        sticky &&
          "sticky top-0 z-[var(--a-z-sticky)] bg-a-surface-1",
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
              className="a-screen-kicker text-[12px] font-semibold uppercase tracking-[0.08em] text-[color:var(--a-title-blue)]"
            >
              {kickerL}
            </p>
          ) : null}
          <div className={cn("flex items-center gap-2.5", kickerL && "mt-1")}>
            <Icon
              className="h-6 w-6 shrink-0 text-[color:var(--a-title-icon)]"
              aria-hidden
            />
            <h1
              suppressHydrationWarning
              className="a-screen-title text-[length:var(--a-title-size)] font-semibold leading-tight tracking-[-0.03em] text-[color:var(--a-title-blue)]"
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

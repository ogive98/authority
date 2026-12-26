"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { useHydratedLocale } from "@/stores/locale-store";
import { routeLabel } from "@/lib/i18n/route-labels";
import { cn } from "@/lib/utils";

function looksLikeRecordId(part: string): boolean {
  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      part,
    )
  ) {
    return true;
  }
  if (/^c[a-z0-9]{20,}$/i.test(part)) return true;
  return false;
}

function labelForPart(
  part: string,
  parent: string | undefined,
  locale: "fr" | "it",
): string {
  if (looksLikeRecordId(part)) {
    if (
      parent === "products" ||
      parent === "customers" ||
      parent === "suppliers" ||
      parent === "employees"
    ) {
      return routeLabel("fiche", locale, "fiche");
    }
    return routeLabel("detail", locale, "detail");
  }
  return routeLabel(part, locale);
}

/** Soft path bar — no frames. FR / IT via hydrated locale (D184, UI-D-035). */
export function ShellBreadcrumbs() {
  const pathname = usePathname();
  const locale = useHydratedLocale();
  if (pathname === "/") return null;

  const parts = pathname.split("/").filter(Boolean);
  const home = routeLabel("", locale);
  const crumbs = [
    { href: "/", label: home },
    ...parts.map((part, i) => ({
      href: "/" + parts.slice(0, i + 1).join("/"),
      label: labelForPart(part, i > 0 ? parts[i - 1] : undefined, locale),
    })),
  ];

  return (
    <nav
      aria-label={locale === "it" ? "Percorso" : "Fil d’Ariane"}
      data-constitution=""
      className="flex h-8 min-w-0 shrink-0 items-center gap-1 overflow-hidden px-4 text-[12px] text-a-fg-muted"
    >
      {crumbs.map((c, i) => {
        const last = i === crumbs.length - 1;
        return (
          <span
            key={c.href}
            className={cn(
              "flex min-w-0 items-center gap-1",
              last && "shrink-0",
            )}
          >
            {i > 0 ? (
              <ChevronRight
                className="h-3.5 w-3.5 shrink-0 text-a-fg-subtle"
                strokeWidth={1.75}
                aria-hidden
              />
            ) : null}
            {last ? (
              <span
                className="block truncate font-medium text-a-fg"
                aria-current="page"
              >
                {c.label}
              </span>
            ) : (
              <Link
                href={c.href}
                prefetch={false}
                className="block max-w-full truncate hover:text-a-accent"
              >
                {c.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { House, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useShellT } from "@/stores/locale-store";

const MOBILE_ITEMS = [
  { href: "/", labelKey: "navHome", icon: House },
  { href: "/settings", labelKey: "navSettings", icon: Settings },
] as const;

/** Bottom nav mobile — role-critical only (no /dev noise in product chrome). */
export function MobileBottomNav() {
  const pathname = usePathname();
  const { t } = useShellT();

  return (
    <nav
      className="a-glass-strong fixed inset-x-0 bottom-0 z-[var(--a-z-sticky)] flex h-12 items-stretch md:hidden"
      aria-label={t("mobileNav")}
    >
      {MOBILE_ITEMS.map((item) => {
        const active =
          item.href === "/"
            ? pathname === "/"
            : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={item.href === "/" ? undefined : false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] tracking-[-0.01em]",
              active
                ? "font-semibold text-a-accent"
                : "font-medium text-a-fg-muted",
            )}
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            <span className="truncate">{t(item.labelKey)}</span>
          </Link>
        );
      })}
    </nav>
  );
}

"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { AButton } from "@/components/a/a-button";
import { ASkipLink } from "@/components/a/a-skip-link";
import { PwaInstall } from "@/components/pwa/pwa-install";
import {
  PORTAL_API,
  PORTAL_CLAIMS_PATH,
  PORTAL_DOCUMENTS_PATH,
  PORTAL_DELIVERIES_PATH,
  PORTAL_FINANCE_PATH,
  PORTAL_HOME_PATH,
  PORTAL_LOGIN_PATH,
  PORTAL_MESSAGES_PATH,
  PORTAL_ORDERS_PATH,
  PORTAL_SALUBRITA_PATH,
} from "@/lib/customer-portal";
import {
  portalFeatureEnabled,
  type PortalFeatureMap,
} from "@/lib/portal-features";

function navClass(active: boolean): string {
  return [
    "a-action-quiet inline-flex shrink-0 items-center whitespace-nowrap rounded-[var(--a-radius-sm)] px-2.5 py-1.5 text-[length:var(--a-text-sm)] font-medium sm:px-3",
    active
      ? "bg-a-accent-muted text-a-fg"
      : "text-a-fg-muted hover:bg-a-surface-3 hover:text-a-fg",
  ].join(" ");
}

const NAV = [
  { href: PORTAL_HOME_PATH, label: "Accueil", match: "exact" as const },
  {
    href: PORTAL_ORDERS_PATH,
    label: "Commandes",
    match: "prefix" as const,
    feature: "orders",
  },
  {
    href: PORTAL_DELIVERIES_PATH,
    label: "Livraisons",
    match: "prefix" as const,
    feature: "deliveries",
  },
  {
    href: PORTAL_FINANCE_PATH,
    label: "Finance",
    match: "prefix" as const,
    feature: "finance",
  },
  {
    href: PORTAL_SALUBRITA_PATH,
    label: "Salubrité",
    match: "prefix" as const,
    feature: "salubrita",
  },
  {
    href: PORTAL_CLAIMS_PATH,
    label: "Réclamations",
    match: "prefix" as const,
    feature: "claims",
  },
  {
    href: PORTAL_MESSAGES_PATH,
    label: "Messages",
    match: "prefix" as const,
    feature: "messages",
  },
  {
    href: PORTAL_DOCUMENTS_PATH,
    label: "Documents",
    match: "prefix" as const,
    feature: "documents",
  },
] as const;

export function PortalShell({
  children,
  customerLabel,
  features,
}: {
  children: ReactNode;
  customerLabel?: string;
  features?: PortalFeatureMap;
}) {
  const router = useRouter();
  const rawPathname = usePathname();
  // L'export statique PWA sert les routes avec un slash final (/portal/).
  const pathname =
    rawPathname.length > 1 ? rawPathname.replace(/\/+$/, "") : rawPathname;

  async function logout() {
    try {
      await fetch(PORTAL_API.logout, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      });
    } catch {
      /* still leave */
    }
    router.replace(PORTAL_LOGIN_PATH);
    router.refresh();
  }

  return (
    <div className="flex min-h-screen flex-col bg-a-surface-1 text-a-fg">
      <ASkipLink />
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-a-border-subtle bg-a-surface-2 px-[var(--a-space-5)]">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <Link
            href={PORTAL_HOME_PATH}
            className="inline-flex min-w-0 shrink-0 items-center gap-2.5"
            aria-label="Fattorie Covelli Portal — Powered by AUTHORITY®"
            title="Powered by AUTHORITY®"
          >
            <Image
              src="/brand/company-logo.png"
              alt="Fattorie Covelli"
              width={160}
              height={44}
              className="a-brand-logo h-8 w-auto object-contain object-left"
              priority
            />
            <span className="hidden min-w-0 flex-col leading-[1.05] sm:flex">
              <span className="text-[9px] font-medium tracking-[0.04em] text-a-fg-subtle">
                Powered by
              </span>
              <span className="inline-flex items-baseline gap-0.5 text-[12px] font-medium tracking-[-0.02em] text-a-fg">
                AUTHORITY
                <sup className="text-[0.65em] text-a-fg-subtle" aria-label="marque déposée">
                  ®
                </sup>
              </span>
            </span>
          </Link>
          {customerLabel ? (
            <span className="hidden max-w-[14rem] truncate text-[length:var(--a-text-xs)] text-a-fg-muted lg:inline">
              {customerLabel}
            </span>
          ) : null}
        </div>
        <nav
          className="flex min-w-0 flex-1 items-center justify-start gap-1 overflow-x-auto sm:justify-end sm:gap-2"
          aria-label="Navigation portail"
        >
          {NAV.map((item) => {
            const feature = "feature" in item ? item.feature : undefined;
            if (feature && !portalFeatureEnabled(features, feature)) {
              return null;
            }
            const active =
              item.match === "exact"
                ? pathname === item.href
                : pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={navClass(active)}
              >
                {item.label}
              </Link>
            );
          })}
          <span className="inline-flex shrink-0 items-center gap-1 sm:gap-2">
            <PwaInstall />
            <AButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void logout()}
            >
              Déconnexion
            </AButton>
          </span>
        </nav>
      </header>
      <main id="main" className="min-h-0 flex-1 overflow-auto px-[var(--a-space-5)] py-[var(--a-space-5)]">
        {children}
      </main>
    </div>
  );
}

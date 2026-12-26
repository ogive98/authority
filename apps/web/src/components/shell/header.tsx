"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Bell,
  CloudDownload,
  Gauge,
  Languages,
  Menu,
  Search,
} from "lucide-react";
import { PwaInstall } from "@/components/pwa/pwa-install";
import { formatIntlTime } from "@/lib/i18n/format";
import { useNotificationsStore } from "@/stores/notifications-store";
import { usePrefsStore } from "@/stores/prefs-store";
import { isNotifSourceKey } from "@/lib/notification-prefs";
import { useShellStore } from "@/stores/shell-store";
import {
  useHydratedLocale,
  useLocaleStore,
  useShellT,
} from "@/stores/locale-store";
import { putUserSetting } from "@/lib/settings";
import { OrderCycleWizardHost } from "@/components/sales/order-cycle-wizard";
import { DocSealModeSelect } from "@/components/doc-seal-mode-select";
import { CompanyBrandPlate } from "./company-brand-plate";
import { MessagingBell } from "./messaging-bell";
import { PrintBell } from "./print-bell";
import { UserMenu } from "./user-menu";
import { cn } from "@/lib/utils";
import { AuthorityXOverlay } from "./authority-x-overlay";
import type { ElectronAuthorityXApi } from "@/types/electron-api";

function IconBtn({
  label,
  children,
  onClick,
  className,
  ariaExpanded,
  controls,
}: {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  className?: string;
  ariaExpanded?: boolean;
  controls?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-expanded={ariaExpanded}
      aria-controls={controls}
      onClick={onClick}
      className={cn(
        "a-action-quiet inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-a-fg-muted hover:bg-a-surface-3",
        className,
      )}
    >
      {children}
    </button>
  );
}

/**
 * Graphite topbar — trois pilules : marque · outils/recherche · compte.
 */
export function ShellHeader() {
  const { t, unread: unreadLabel } = useShellT();
  const setLocale = useLocaleStore((s) => s.setLocale);
  const locale = useHydratedLocale();
  const [axOpen, setAxOpen] = useState(false);
  const [clock, setClock] = useState("--:--");
  const [netOnline, setNetOnline] = useState(true);
  const setMobileNavOpen = useShellStore((s) => s.setMobileNavOpen);
  const setPaletteOpen = useShellStore((s) => s.setPaletteOpen);
  const dockMobileOpen = useShellStore((s) => s.dockMobileOpen);
  const setDockMobileOpen = useShellStore((s) => s.setDockMobileOpen);
  const setInboxOpen = useNotificationsStore((s) => s.setInboxOpen);
  const items = useNotificationsStore((s) => s.items);
  const notifMuted = usePrefsStore((s) => s.notifMuted);
  const unread = useMemo(
    () =>
      items.filter((n) => {
        if (n.read) return false;
        if (isNotifSourceKey(n.source) && notifMuted[n.source]) return false;
        return true;
      }).length,
    [items, notifMuted],
  );
  const [bellPulse, setBellPulse] = useState(false);

  useEffect(() => {
    const onPulse = () => {
      setBellPulse(true);
      window.setTimeout(() => setBellPulse(false), 3200);
    };
    window.addEventListener("authority:notif-bell-pulse", onPulse);
    return () =>
      window.removeEventListener("authority:notif-bell-pulse", onPulse);
  }, []);

  useEffect(() => {
    const onOpen = () => setAxOpen(true);
    window.addEventListener("authority:open-x", onOpen);
    return () => window.removeEventListener("authority:open-x", onOpen);
  }, []);

  useEffect(() => {
    const tick = () =>
      setClock(
        formatIntlTime(new Date(), locale, {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }),
      );
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, [locale]);

  useEffect(() => {
    setNetOnline(navigator.onLine);
    function onOnline() {
      setNetOnline(true);
    }
    function onOffline() {
      setNetOnline(false);
    }
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  function toggleLocaleAndSync() {
    const next = locale === "fr" ? "it" : "fr";
    setLocale(next);
    void putUserSetting("ui.locale", next === "fr" ? "fr-TN" : "it-IT");
  }

  function openAuthorityX() {
    const bridge =
      typeof window !== "undefined"
        ? (
            window as Window & {
              electronAPI?: { authorityX?: ElectronAuthorityXApi };
            }
          ).electronAPI?.authorityX
        : undefined;
    if (bridge) {
      void bridge.open();
      return;
    }
    setAxOpen(true);
  }

  return (
    <header
      data-constitution=""
      className="a-appbar a-c-shellbar relative z-[var(--a-z-sticky)] flex h-[60px] w-full shrink-0 items-center gap-2 md:gap-2.5"
    >
      <div className="a-pill hidden h-[52px] shrink-0 items-center gap-2 rounded-full px-4 md:flex">
        <CompanyBrandPlate className="min-w-0 shrink-0" />
      </div>

      <button
        type="button"
        className="a-action-quiet inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-a-surface-2 text-a-fg-muted shadow-[var(--a-shadow-card)] md:hidden"
        aria-label={t("expandNav")}
        aria-controls="shell-sidebar-mobile"
        onClick={() => setMobileNavOpen(true)}
      >
        <Menu className="h-4 w-4" strokeWidth={1.5} />
      </button>

      <div className="a-pill flex h-[52px] min-w-0 items-center gap-0.5 rounded-full px-1.5 md:gap-1.5 md:px-2 lg:flex-1">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className={cn(
            "a-search-trigger flex h-9 w-9 min-w-0 shrink-0 items-center justify-center rounded-full bg-a-surface-3",
            "text-left text-[length:var(--a-text-sm)] text-a-fg-muted transition-colors",
            "hover:bg-a-surface-4 hover:text-a-fg",
            "lg:w-auto lg:flex-1 lg:shrink lg:justify-start lg:gap-2.5 lg:px-3.5",
          )}
          aria-label={t("searchAria")}
        >
          <Search className="h-4 w-4 shrink-0 text-a-fg-muted" strokeWidth={1.75} />
          <span className="hidden min-w-0 flex-1 truncate lg:inline">
            {t("searchPlaceholder")}
          </span>
          <kbd className="a-mono hidden shrink-0 rounded-md bg-a-surface-2 px-1.5 py-0.5 text-[10px] text-a-fg-subtle lg:inline">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          title={t("authorityXOpen")}
          aria-label={t("authorityXOpen")}
          onClick={openAuthorityX}
          className={cn(
            "a-authority-x group relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
            "text-[14px] font-bold tracking-tighter text-a-fg",
            "transition-colors duration-200 hover:bg-a-surface-3",
          )}
        >
          <span className="relative z-[1]">X</span>
        </button>

        <IconBtn
          label={unread > 0 ? unreadLabel(unread) : t("notifications")}
          onClick={() => setInboxOpen(true)}
          className={cn("relative", bellPulse && "a-notif-bell-pulse")}
        >
          <Bell className="h-4 w-4" strokeWidth={1.5} />
          {unread > 0 ? (
            <span className="absolute top-1 right-1 size-2 rounded-full bg-a-danger ring-2 ring-[var(--a-surface-2)]" />
          ) : null}
        </IconBtn>

        <IconBtn
          label={t("dockOpen")}
          onClick={() => setDockMobileOpen(true)}
          className="xl:hidden"
          ariaExpanded={dockMobileOpen}
          controls="shell-dock-sheet"
        >
          <Gauge className="h-4 w-4" strokeWidth={1.5} />
        </IconBtn>

        <div className="hidden items-center gap-0.5 lg:flex">
          <span className="hidden xl:inline-flex">
            <OrderCycleWizardHost />
          </span>
          <DocSealModeSelect compact className="mr-0.5 hidden xl:inline-flex" />

          <PrintBell />
          <MessagingBell />

          <PwaInstall variant="icon" />

          <a
            href="https://pkgs.tailscale.com/stable/tailscale-setup-latest.exe"
            target="_blank"
            rel="noreferrer"
            title={
              locale === "it"
                ? "Scarica Tailscale (Windows)"
                : "Télécharger Tailscale (Windows)"
            }
            aria-label={
              locale === "it"
                ? "Scarica Tailscale (Windows)"
                : "Télécharger Tailscale (Windows)"
            }
            className="a-action-quiet hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-a-fg-muted transition-colors hover:bg-a-surface-3 hover:text-a-fg xl:inline-flex"
          >
            <CloudDownload className="h-4 w-4" strokeWidth={1.5} />
          </a>
        </div>
      </div>

      <div className="a-pill flex h-[52px] shrink-0 items-center gap-1 rounded-full pl-1.5 pr-1.5 md:pl-3 md:pr-2">
        <span className="mr-1 hidden items-center gap-2 text-[11px] font-medium text-a-fg-muted lg:inline-flex">
          <span
            className="inline-flex items-center"
            title={netOnline ? t("online") : t("wifiOffline")}
            aria-label={netOnline ? t("online") : t("wifiOffline")}
          >
            <span
              className={cn(
                "inline-block size-1.5 rounded-full",
                netOnline ? "bg-a-success" : "bg-a-danger",
              )}
              aria-hidden
            />
          </span>
          <span className="a-mono text-a-fg-subtle">{clock}</span>
        </span>

        <button
          type="button"
          onClick={toggleLocaleAndSync}
          className="hidden h-9 items-center rounded-full px-2 text-[11px] font-semibold uppercase tracking-wide text-a-fg-muted hover:bg-a-surface-3 hover:text-a-fg md:inline-flex"
          aria-label={t("langToggle")}
        >
          {locale === "it" ? "IT" : "FR"}
        </button>

        <button
          type="button"
          onClick={toggleLocaleAndSync}
          title={t("langToggle")}
          aria-label={t("langToggle")}
          className="a-action-quiet inline-flex h-9 w-9 items-center justify-center rounded-full text-a-fg-muted hover:bg-a-surface-3 md:hidden"
        >
          <Languages className="h-4 w-4" strokeWidth={1.5} aria-hidden />
        </button>

        <UserMenu />
      </div>

      <AuthorityXOverlay open={axOpen} onOpenChange={setAxOpen} />
    </header>
  );
}

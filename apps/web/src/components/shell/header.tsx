"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Bell,
  CloudDownload,
  Ghost,
  Languages,
  Menu,
  Search,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { PwaInstall } from "@/components/pwa/pwa-install";
import { useNotificationsStore } from "@/stores/notifications-store";
import { usePrefsStore } from "@/stores/prefs-store";
import { isNotifSourceKey } from "@/lib/notification-prefs";
import { useShellStore } from "@/stores/shell-store";
import { useLocaleStore, useShellT } from "@/stores/locale-store";
import { putUserSetting } from "@/lib/settings";
import { OrderCycleWizardHost } from "@/components/sales/order-cycle-wizard";
import { DocSealModeSelect } from "@/components/doc-seal-mode-select";
import { CompanyBrandPlate } from "./company-brand-plate";
import { MessagingBell } from "./messaging-bell";
import { PrintBell } from "./print-bell";
import { ThemeModeSwitch } from "./mode-switch";
import { UserMenu } from "./user-menu";
import { cn } from "@/lib/utils";
import { AuthorityXOverlay } from "./authority-x-overlay";
import type { ElectronAuthorityXApi } from "@/types/electron-api";

function IconBtn({
  label,
  children,
  onClick,
  className,
}: {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "a-action-quiet inline-flex h-8 w-8 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Animated enter-only ops mode icon — disappears once its mode is active. */
function OpsModeIcon({
  hidden,
  label,
  lockedHint,
  icon: Icon,
  toneClass,
  onEnter,
}: {
  hidden: boolean;
  label: string;
  lockedHint: string;
  icon: LucideIcon;
  toneClass: string;
  onEnter: () => void;
}) {
  if (hidden) return null;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onEnter}
      className={cn(
        "a-ops-mode-icon group relative inline-flex h-7 w-7 items-center justify-center",
        "text-a-fg-muted transition-colors duration-200 hover:text-a-fg",
        toneClass,
      )}
    >
      <Icon
        className="h-3.5 w-3.5 transition-transform duration-300 group-hover:rotate-12"
        strokeWidth={1.5}
      />
      <span className="sr-only">{lockedHint}</span>
    </button>
  );
}

/**
 * Full-width topbar — Covelli brand · ⌘K · status · ops (D294).
 */
export function ShellHeader() {
  const { t, unread: unreadLabel } = useShellT();
  const setLocale = useLocaleStore((s) => s.setLocale);
  const locale = useLocaleStore((s) => s.locale);
  const theme = usePrefsStore((s) => s.theme);
  const setTheme = usePrefsStore((s) => s.setTheme);
  const [axOpen, setAxOpen] = useState(false);
  const [clock, setClock] = useState("--:--");
  const [netOnline, setNetOnline] = useState(true);
  const setMobileNavOpen = useShellStore((s) => s.setMobileNavOpen);
  const setPaletteOpen = useShellStore((s) => s.setPaletteOpen);
  const patchEnabled = useShellStore((s) => s.patchEnabled);
  const ghostEnabled = useShellStore((s) => s.ghostEnabled);
  const enterPatch = useShellStore((s) => s.enterPatch);
  const enterGhost = useShellStore((s) => s.enterGhost);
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
        new Date().toLocaleTimeString("fr-TN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }),
      );
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, []);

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

  useEffect(() => {
    document.documentElement.setAttribute(
      "data-patch",
      patchEnabled ? "on" : "off",
    );
  }, [patchEnabled]);

  useEffect(() => {
    document.documentElement.setAttribute(
      "data-ghost",
      ghostEnabled ? "on" : "off",
    );
  }, [ghostEnabled]);

  function applyTheme(next: "dark" | "light") {
    setTheme(next);
    void putUserSetting("ui.theme", next);
  }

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

  const anyOps = patchEnabled || ghostEnabled;

  return (
    <header className="a-appbar relative z-[var(--a-z-sticky)] flex h-14 w-full shrink-0 items-center gap-2 border-b border-[color:var(--a-border-subtle)] px-3 md:gap-3 md:px-5">
      <button
        type="button"
        className="a-action-quiet inline-flex h-9 w-9 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted md:hidden"
        aria-label={t("expandNav")}
        aria-controls="shell-sidebar-mobile"
        onClick={() => setMobileNavOpen(true)}
      >
        <Menu className="h-4 w-4" strokeWidth={1.5} />
      </button>

      <CompanyBrandPlate className="min-w-0 shrink-0" />

      <div className="flex min-w-0 flex-1 justify-center px-1 md:px-4">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className={cn(
            "a-underlay flex h-9 w-full max-w-xl items-center gap-2.5 rounded-full px-4",
            "text-left text-[length:var(--a-text-sm)] text-a-fg-muted transition-colors",
            "hover:bg-a-surface-3 hover:text-a-fg",
          )}
          aria-label={t("searchAria")}
        >
          <Search className="h-4 w-4 shrink-0 text-a-accent" strokeWidth={1.5} />
          <span className="min-w-0 flex-1 truncate">{t("searchPlaceholder")}</span>
          <kbd className="a-mono hidden shrink-0 rounded-md bg-a-surface-3 px-1.5 py-0.5 text-[10px] text-a-fg-subtle sm:inline">
            ⌘K
          </kbd>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        <button
          type="button"
          onClick={toggleLocaleAndSync}
          className="mr-1 text-[11px] font-medium uppercase tracking-wide text-a-fg hover:text-a-accent"
          aria-label={t("langToggle")}
        >
          {locale === "it" ? "IT" : "FR"}
        </button>
        <span className="mr-1 hidden items-center gap-2 text-[11px] font-medium text-a-fg-muted md:inline-flex">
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

        <OrderCycleWizardHost />
        <DocSealModeSelect compact className="mr-1" />

        <button
          type="button"
          title={t("authorityXOpen")}
          aria-label={t("authorityXOpen")}
          onClick={openAuthorityX}
          className={cn(
            "a-authority-x group relative inline-flex h-8 w-8 shrink-0 items-center justify-center",
            "text-[14px] font-bold tracking-tighter text-a-accent",
            "transition-opacity duration-200 hover:opacity-80",
          )}
        >
          <span className="relative z-[1]">X</span>
        </button>

        <PrintBell />
        <MessagingBell />

        <IconBtn
          label={unread > 0 ? unreadLabel(unread) : t("notifications")}
          onClick={() => setInboxOpen(true)}
          className={cn("relative", bellPulse && "a-notif-bell-pulse")}
        >
          <Bell className="h-4 w-4" strokeWidth={1.5} />
          {unread > 0 ? (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-a-danger px-1 text-[9px] font-medium text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </IconBtn>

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
          className="a-action-quiet inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted transition-colors hover:text-a-fg"
        >
          <CloudDownload className="h-4 w-4" strokeWidth={1.5} />
        </a>

        <div className="mx-0.5 hidden h-5 w-px bg-a-surface-4 sm:block" aria-hidden />

        <div className="flex items-center gap-0">
          <OpsModeIcon
            hidden={patchEnabled || ghostEnabled}
            label={t("patchEnter")}
            lockedHint={t("modeLockedHint")}
            icon={Wrench}
            toneClass="hover:text-a-warning"
            onEnter={enterPatch}
          />
          <OpsModeIcon
            hidden={ghostEnabled}
            label={t("ghostEnter")}
            lockedHint={t("modeLockedHint")}
            icon={Ghost}
            toneClass="hover:text-a-accent"
            onEnter={enterGhost}
          />
        </div>

        {anyOps ? (
          <span
            className="a-mono hidden max-w-[7rem] truncate rounded-full bg-a-surface-3 px-2 py-0.5 text-[9px] text-a-fg-subtle xl:inline"
            title={t("modeLockedHint")}
          >
            {[patchEnabled ? "PATCH" : null, ghostEnabled ? "GHOST" : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        ) : null}

        <ThemeModeSwitch theme={theme} onThemeChange={applyTheme} />

        <button
          type="button"
          onClick={toggleLocaleAndSync}
          title={t("langToggle")}
          aria-label={t("langToggle")}
          className="a-action-quiet inline-flex h-8 w-8 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted md:hidden"
        >
          <Languages className="h-4 w-4" strokeWidth={1.5} aria-hidden />
        </button>

        <UserMenu />
      </div>

      <AuthorityXOverlay open={axOpen} onOpenChange={setAxOpen} />
    </header>
  );
}

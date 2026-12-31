"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  HelpCircle,
  LogOut,
  MessageSquare,
  MoonStar,
  PanelLeft,
  PanelLeftClose,
  PencilLine,
  Settings2,
  SunMedium,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  BUSINESS_LOGIN_PATH,
  logoutBusiness,
} from "@/lib/business-auth";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { useLicenseModuleKeys } from "@/hooks/use-license-modules";
import { licenseAllowsModule } from "@/lib/license-modules";
import { putUserSetting } from "@/lib/settings";
import { usePrefsStore, type ThemeMode } from "@/stores/prefs-store";
import { useShellStore } from "@/stores/shell-store";
import { useShellT } from "@/stores/locale-store";
import { iconForModule } from "./module-icons";
import { rootModuleKey, type RegistryModule } from "@/lib/registry";
import { MESSAGING_PATH } from "@/lib/messaging";

const STROKE = 1.5;
/** Modules that belong under « Système », not the business rail. */
const SYSTEM_MODULE_KEYS = new Set(["repair", "settings"]);

/**
 * Graphite rail — groupes en cartes flottantes : apparence (thème), modules,
 * système.
 */
export function ShellSidebar() {
  const { t } = useShellT();
  const pathname = usePathname();
  const router = useRouter();
  const railCollapsed = useShellStore((s) => s.railCollapsed);
  const setRailCollapsed = useShellStore((s) => s.setRailCollapsed);
  const narrowViewport = useMediaQuery("(max-width: 1023px)");
  const [narrowExpanded, setNarrowExpanded] = useState(false);
  const autoCollapseSec = usePrefsStore((s) => s.sidebarAutoCollapseSec);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoveringRef = useRef(false);
  // Seul le repli automatique (inactivité) se rouvre au survol ; un clic manuel
  // ne doit pas être annulé par l'enter déclenché pendant la transition de largeur.
  const autoCollapsedRef = useRef(false);

  const theme = usePrefsStore((s) => s.theme);
  const setTheme = usePrefsStore((s) => s.setTheme);

  const mobileOpen = useShellStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useShellStore((s) => s.setMobileNavOpen);
  const selectedModuleId = useShellStore((s) => s.selectedModuleId);
  const setSelectedModuleId = useShellStore((s) => s.setSelectedModuleId);
  const { data: registry } = useMeRegistry();
  const { moduleKeys: licenseKeys } = useLicenseModuleKeys();
  // The graphic editor calls /api/v1/doc-templates, gated by the `print`
  // module: never offer it when the license edition excludes `print`.
  const editorLicensed = licenseAllowsModule(licenseKeys, "print") === true;

  const { businessModules, systemFromRegistry } = useMemo(() => {
    const business: RegistryModule[] = [];
    const system: RegistryModule[] = [];
    for (const mod of registry.modules) {
      // Grouped sub-modules live inside their parent hub, not the rail.
      if (mod.parentKey) continue;
      if (SYSTEM_MODULE_KEYS.has(mod.key)) system.push(mod);
      else business.push(mod);
    }
    return { businessModules: business, systemFromRegistry: system };
  }, [registry.modules]);

  const activeRootKey = useMemo(
    () => (selectedModuleId ? rootModuleKey(registry, selectedModuleId) : null),
    [registry, selectedModuleId],
  );

  // Below lg the rail defaults to the icon rail so the main column keeps its
  // room (768 px debt, Lot 9); the toggle still expands it on demand.
  const collapsed = narrowViewport ? !narrowExpanded : railCollapsed;
  const widthClass = collapsed
    ? "w-[4.75rem]"
    : "w-[var(--a-sidebar-width)]";

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleCollapse = useCallback(() => {
    clearTimer();
    if (autoCollapseSec <= 0) return;
    timerRef.current = setTimeout(() => {
      if (!hoveringRef.current) {
        autoCollapsedRef.current = true;
        setRailCollapsed(true);
      }
    }, autoCollapseSec * 1000);
  }, [autoCollapseSec, clearTimer]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  useEffect(() => {
    if (narrowViewport || railCollapsed || hoveringRef.current) return;
    scheduleCollapse();
  }, [autoCollapseSec, narrowViewport, railCollapsed, scheduleCollapse]);

  function onSidebarEnter() {
    hoveringRef.current = true;
    clearTimer();
    if (
      !narrowViewport &&
      railCollapsed &&
      autoCollapsedRef.current &&
      autoCollapseSec > 0
    ) {
      autoCollapsedRef.current = false;
      setRailCollapsed(false);
    }
  }

  function onSidebarLeave() {
    hoveringRef.current = false;
    if (narrowViewport) return;
    scheduleCollapse();
  }

  function toggleRail() {
    clearTimer();
    if (narrowViewport) {
      setNarrowExpanded((v) => !v);
      return;
    }
    autoCollapsedRef.current = false;
    const next = !useShellStore.getState().railCollapsed;
    setRailCollapsed(next);
    if (!next && autoCollapseSec > 0 && !hoveringRef.current) {
      timerRef.current = setTimeout(() => {
        if (!hoveringRef.current) {
          autoCollapsedRef.current = true;
          setRailCollapsed(true);
        }
      }, autoCollapseSec * 1000);
    }
  }

  function applyTheme(next: ThemeMode) {
    setTheme(next);
    void putUserSetting("ui.theme", next);
  }

  function activateModule(key: string) {
    const rootKey = rootModuleKey(registry, key);
    setSelectedModuleId(rootKey);
    setMobileNavOpen(false);
    // SHIELD opens its own security dashboard, not the module hub.
    if (rootKey === "shield") {
      if (pathname !== "/shield") router.push("/shield");
      return;
    }
    // D294 / Aide : features live on Mission Control — never deep-link past the hub.
    if (pathname !== "/") router.push("/");
  }

  function SectionLabel({
    children,
    expanded,
    first = false,
  }: {
    children: string;
    expanded: boolean;
    first?: boolean;
  }) {
    if (!expanded) return null;
    return (
      <p
        className={cn(
          "px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-a-fg-subtle",
          first ? "pt-0.5" : "pt-2",
        )}
      >
        {children}
      </p>
    );
  }

  function ModuleRow({
    mod,
    expanded,
  }: {
    mod: RegistryModule;
    expanded: boolean;
  }) {
    const Icon = iconForModule(mod.key);
    const on = activeRootKey === mod.key;
    return (
      <li>
        <button
          type="button"
          title={mod.name}
          className={cn(
            "a-nav-row group flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left",
            on && "is-active",
            !expanded && "justify-center px-0 py-2.5",
          )}
          aria-current={on ? "true" : undefined}
          onClick={() => activateModule(mod.key)}
        >
          <Icon
            className={cn(
              "h-[18px] w-[18px] shrink-0",
              on ? "text-a-accent-fg" : "text-a-fg-subtle",
            )}
            strokeWidth={STROKE}
            aria-hidden
          />
          {expanded ? (
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-[13px] tracking-[-0.01em]",
                on
                  ? "font-medium text-a-accent-fg"
                  : "font-medium text-a-fg-muted group-hover:text-a-fg",
              )}
            >
              {mod.name}
            </span>
          ) : null}
        </button>
      </li>
    );
  }

  function SystemLink({
    href,
    label,
    icon: Icon,
    expanded,
    onClick,
  }: {
    href?: string;
    label: string;
    icon: typeof HelpCircle;
    expanded: boolean;
    onClick?: () => void;
  }) {
    const className = cn(
      "a-nav-row group flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-a-fg-muted hover:text-a-fg",
      !expanded && "justify-center px-0 py-2.5",
    );
    const inner = (
      <>
        <Icon
          className="h-[18px] w-[18px] shrink-0 text-a-fg-subtle group-hover:text-a-fg"
          strokeWidth={STROKE}
          aria-hidden
        />
        {expanded ? (
          <span className="truncate text-[13px] font-medium">{label}</span>
        ) : null}
      </>
    );
    if (href) {
      return (
        <li>
          <Link
            href={href}
            title={label}
            className={className}
            prefetch={false}
            onClick={() => {
              setMobileNavOpen(false);
              onClick?.();
            }}
          >
            {inner}
          </Link>
        </li>
      );
    }
    return (
      <li>
        <button
          type="button"
          title={label}
          className={className}
          onClick={onClick}
        >
          {inner}
        </button>
      </li>
    );
  }

  function AppearanceGroup({ expanded }: { expanded: boolean }) {
    const isDark = theme === "dark";
    return (
      <div
        className={cn(
          "a-rail-group a-rail-appearance a-pill shrink-0 rounded-[22px]",
          expanded ? "p-1.5" : "flex flex-col items-center gap-1 p-1.5",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-1",
            expanded ? "justify-between" : "flex-col",
          )}
        >
          <div className={cn("flex items-center gap-1", !expanded && "flex-col")}>
            <button
              type="button"
              title={t("themeLight")}
              aria-label={t("themeLight")}
              aria-pressed={!isDark}
              onClick={() => applyTheme("light")}
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors",
                !isDark
                  ? "bg-a-accent text-a-accent-fg"
                  : "text-a-fg-muted hover:bg-a-surface-3 hover:text-a-fg",
              )}
            >
              <SunMedium className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              title={t("themeDark")}
              aria-label={t("themeDark")}
              aria-pressed={isDark}
              onClick={() => applyTheme("dark")}
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors",
                isDark
                  ? "bg-a-accent text-a-accent-fg"
                  : "text-a-fg-muted hover:bg-a-surface-3 hover:text-a-fg",
              )}
            >
              <MoonStar className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        </div>
      </div>
    );
  }

  function NavBody({
    mobile = false,
    collapsed: railCollapsed,
  }: {
    mobile?: boolean;
    collapsed: boolean;
  }) {
    const expanded = mobile || !railCollapsed;
    const repair =
      systemFromRegistry.find((m) => m.key === "repair") ?? null;
    const settingsMod =
      systemFromRegistry.find((m) => m.key === "settings") ?? null;

    return (
      <div className="flex h-full min-h-0 flex-col gap-2">
        <div
          className={cn(
            "flex gap-1",
            expanded ? "items-stretch" : "flex-col items-center",
          )}
        >
          <div className={cn(expanded ? "min-w-0 flex-1" : "flex justify-center")}>
            <AppearanceGroup expanded={expanded} />
          </div>
          {!mobile && !expanded ? (
            <button
              type="button"
              title={railCollapsed ? t("expandNav") : t("collapseNav")}
              aria-label={railCollapsed ? t("expandNav") : t("collapseNav")}
              className="a-pill inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-a-fg-subtle hover:text-a-fg"
              onClick={toggleRail}
            >
              <PanelLeft className="h-4 w-4" strokeWidth={STROKE} />
            </button>
          ) : null}
        </div>

        {!mobile && expanded ? (
          <div className="flex justify-end px-0.5">
            <button
              type="button"
              title={railCollapsed ? t("expandNav") : t("collapseNav")}
              aria-label={railCollapsed ? t("expandNav") : t("collapseNav")}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-a-fg-subtle hover:bg-a-surface-3 hover:text-a-fg"
              onClick={toggleRail}
            >
              <PanelLeftClose className="h-3.5 w-3.5" strokeWidth={STROKE} />
            </button>
          </div>
        ) : null}

        <nav
          className="a-pill a-rail-nav a-ios-scroll min-h-0 flex-1 overflow-y-auto overscroll-y-contain rounded-[22px] px-1.5 py-2"
          aria-label={t("modules")}
        >
          <SectionLabel expanded={expanded} first>
            {t("modules")}
          </SectionLabel>
          <ul className="flex flex-col gap-0.5">
            {businessModules.map((mod) => (
              <ModuleRow key={mod.key} mod={mod} expanded={expanded} />
            ))}
          </ul>

          <div
            className={cn("my-2 h-px bg-a-surface-4", expanded ? "mx-2" : "mx-1")}
            aria-hidden
          />

          <SectionLabel expanded={expanded}>{t("systemSection")}</SectionLabel>
          <ul className="flex flex-col gap-0.5">
            {repair ? <ModuleRow mod={repair} expanded={expanded} /> : null}
            <SystemLink
              href={MESSAGING_PATH}
              label={t("messages")}
              icon={MessageSquare}
              expanded={expanded}
            />
            {editorLicensed ? (
              <SystemLink
                href="/editor"
                label={t("editorGraphic")}
                icon={PencilLine}
                expanded={expanded}
              />
            ) : null}
            <SystemLink
              href="/settings"
              label={settingsMod?.name ?? t("preferences")}
              icon={Settings2}
              expanded={expanded}
              onClick={() => {
                if (settingsMod) activateModule("settings");
              }}
            />
            <SystemLink
              href="/help"
              label={t("help")}
              icon={HelpCircle}
              expanded={expanded}
            />
          </ul>
        </nav>

        <div className="a-pill a-rail-group shrink-0 rounded-[22px] p-1.5">
          <ul className="flex flex-col gap-0.5">
            <SystemLink
              label={t("logout")}
              icon={LogOut}
              expanded={expanded}
              onClick={() => {
                setMobileNavOpen(false);
                void (async () => {
                  await logoutBusiness();
                  router.replace(BUSINESS_LOGIN_PATH);
                  router.refresh();
                })();
              }}
            />
          </ul>
        </div>
      </div>
    );
  }

  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-[var(--a-z-dropdown)] bg-black/30 md:hidden"
          aria-label={t("closeMenu")}
          onClick={() => setMobileNavOpen(false)}
        />
      ) : null}

      <aside
        id="shell-sidebar"
        data-constitution=""
        className={cn(
          "a-sidebar hidden h-full min-h-0 shrink-0 flex-col md:flex",
          "transition-[width] duration-200 ease-out motion-reduce:transition-none",
          widthClass,
          collapsed && "is-collapsed",
        )}
        onMouseEnter={onSidebarEnter}
        onMouseLeave={onSidebarLeave}
      >
        <NavBody collapsed={collapsed} />
      </aside>

      <aside
        id="shell-sidebar-mobile"
        data-constitution=""
        aria-hidden={!mobileOpen}
        className={cn(
          "a-sidebar fixed top-[4.25rem] bottom-2 left-2 z-[var(--a-z-dropdown)] flex w-[min(18rem,calc(100vw-1rem))] flex-col rounded-[26px] bg-[var(--a-shell)] p-2 shadow-[var(--a-shadow-panel)] md:hidden",
          "transition-transform duration-200 ease-out",
          mobileOpen
            ? "translate-x-0"
            : "pointer-events-none -translate-x-[110%]",
        )}
      >
        <NavBody mobile collapsed={false} />
      </aside>
    </>
  );
}

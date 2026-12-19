"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  HelpCircle,
  LogOut,
  MessageSquare,
  Moon,
  PanelLeft,
  PanelLeftClose,
  PencilLine,
  Settings2,
  Sun,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  BUSINESS_LOGIN_PATH,
  logoutBusiness,
} from "@/lib/business-auth";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { putUserSetting } from "@/lib/settings";
import {
  PALETTES,
  usePrefsStore,
  type Palette,
  type ThemeMode,
} from "@/stores/prefs-store";
import { useShellStore } from "@/stores/shell-store";
import { useShellT } from "@/stores/locale-store";
import { iconForModule } from "./module-icons";
import type { RegistryModule } from "@/lib/registry";
import { MESSAGING_PATH } from "@/lib/messaging";

const STROKE = 1.5;
/** Modules that belong under « Système », not the business rail. */
const SYSTEM_MODULE_KEYS = new Set(["repair", "settings"]);

const PALETTE_SWATCHES: Record<Palette, string[]> = {
  spectrum: [
    "var(--a-pv-spectrum-1)",
    "var(--a-pv-spectrum-2)",
    "var(--a-pv-spectrum-3)",
    "var(--a-pv-spectrum-4)",
  ],
  citrus: [
    "var(--a-pv-citrus-1)",
    "var(--a-pv-citrus-2)",
    "var(--a-pv-citrus-3)",
    "var(--a-pv-citrus-4)",
  ],
  lagoon: [
    "var(--a-pv-lagoon-1)",
    "var(--a-pv-lagoon-2)",
    "var(--a-pv-lagoon-3)",
    "var(--a-pv-lagoon-4)",
  ],
  berry: [
    "var(--a-pv-berry-1)",
    "var(--a-pv-berry-2)",
    "var(--a-pv-berry-3)",
    "var(--a-pv-berry-4)",
  ],
};

function PaletteRing({ id, className }: { id: Palette; className?: string }) {
  return (
    <span
      className={cn("grid shrink-0 grid-cols-2 gap-[2px]", className)}
      aria-hidden
    >
      {PALETTE_SWATCHES[id].map((c) => (
        <span
          key={c}
          className="size-[6px] rounded-full"
          style={{ background: c }}
        />
      ))}
    </span>
  );
}

/**
 * Spectra rail — groupes en cartes flottantes : apparence (thème, palette),
 * modules, système.
 */
export function ShellSidebar() {
  const { t } = useShellT();
  const pathname = usePathname();
  const router = useRouter();
  const [railCollapsed, setRailCollapsed] = useState(false);
  const autoCollapseSec = usePrefsStore((s) => s.sidebarAutoCollapseSec);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoveringRef = useRef(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const theme = usePrefsStore((s) => s.theme);
  const setTheme = usePrefsStore((s) => s.setTheme);
  const palette = usePrefsStore((s) => s.palette);
  const setPalette = usePrefsStore((s) => s.setPalette);

  const mobileOpen = useShellStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useShellStore((s) => s.setMobileNavOpen);
  const selectedModuleId = useShellStore((s) => s.selectedModuleId);
  const setSelectedModuleId = useShellStore((s) => s.setSelectedModuleId);
  const { data: registry } = useMeRegistry();

  const { businessModules, systemFromRegistry } = useMemo(() => {
    const business: RegistryModule[] = [];
    const system: RegistryModule[] = [];
    for (const mod of registry.modules) {
      if (SYSTEM_MODULE_KEYS.has(mod.key)) system.push(mod);
      else business.push(mod);
    }
    return { businessModules: business, systemFromRegistry: system };
  }, [registry.modules]);

  const widthClass = railCollapsed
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
      if (!hoveringRef.current) setRailCollapsed(true);
    }, autoCollapseSec * 1000);
  }, [autoCollapseSec, clearTimer]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  useEffect(() => {
    if (railCollapsed || hoveringRef.current) return;
    scheduleCollapse();
  }, [autoCollapseSec, railCollapsed, scheduleCollapse]);

  useEffect(() => {
    if (!paletteOpen) return;
    function onDoc(e: MouseEvent) {
      const target = e.target as Element | null;
      if (!target?.closest?.("[data-palette-root]")) {
        setPaletteOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPaletteOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [paletteOpen]);

  function onSidebarEnter() {
    hoveringRef.current = true;
    clearTimer();
    if (railCollapsed && autoCollapseSec > 0) {
      setRailCollapsed(false);
    }
  }

  function onSidebarLeave() {
    hoveringRef.current = false;
    scheduleCollapse();
  }

  function toggleRail() {
    clearTimer();
    setRailCollapsed((c) => {
      const next = !c;
      if (!next && autoCollapseSec > 0 && !hoveringRef.current) {
        timerRef.current = setTimeout(() => {
          if (!hoveringRef.current) setRailCollapsed(true);
        }, autoCollapseSec * 1000);
      }
      return next;
    });
  }

  function applyTheme(next: ThemeMode) {
    setTheme(next);
    void putUserSetting("ui.theme", next);
  }

  function applyPalette(p: Palette) {
    setPalette(p);
    setPaletteOpen(false);
  }

  function activateModule(key: string) {
    setSelectedModuleId(key);
    setMobileNavOpen(false);
    // SHIELD opens its own security dashboard, not the module hub.
    if (key === "shield") {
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
    const on = selectedModuleId === mod.key;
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
          "a-rail-group a-pill shrink-0 rounded-[22px]",
          expanded ? "p-1.5" : "flex flex-col items-center gap-1 p-1.5",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-1",
            expanded && "justify-between",
          )}
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Mode clair"
              aria-label="Mode clair"
              aria-pressed={!isDark}
              onClick={() => applyTheme("light")}
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors",
                !isDark
                  ? "bg-a-accent text-a-accent-fg"
                  : "text-a-fg-muted hover:bg-a-surface-3 hover:text-a-fg",
              )}
            >
              <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              title="Mode sombre"
              aria-label="Mode sombre"
              aria-pressed={isDark}
              onClick={() => applyTheme("dark")}
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors",
                isDark
                  ? "bg-a-accent text-a-accent-fg"
                  : "text-a-fg-muted hover:bg-a-surface-3 hover:text-a-fg",
              )}
            >
              <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            </button>
          </div>

          <div
            data-palette-root
            className={cn("relative", expanded && "ml-auto")}
          >
            {expanded ? (
              <button
                type="button"
                title="Palette de couleurs"
                aria-label="Palette de couleurs"
                aria-haspopup="menu"
                aria-expanded={paletteOpen}
                onClick={() => setPaletteOpen((v) => !v)}
                className={cn(
                  "inline-flex h-8 items-center gap-2 rounded-full bg-a-surface-3 px-3 text-[12px] font-medium text-a-fg-muted transition-colors hover:bg-a-surface-4 hover:text-a-fg",
                  paletteOpen && "bg-a-surface-4 text-a-fg",
                )}
              >
                <PaletteRing id={palette} />
                <span className="capitalize">
                  {PALETTES.find((p) => p.id === palette)?.label ?? palette}
                </span>
              </button>
            ) : (
              <button
                type="button"
                title="Palette de couleurs"
                aria-label="Palette de couleurs"
                aria-haspopup="menu"
                aria-expanded={paletteOpen}
                onClick={() => setPaletteOpen((v) => !v)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-a-surface-3 transition-colors hover:bg-a-surface-4"
              >
                <PaletteRing id={palette} />
              </button>
            )}

            {paletteOpen ? (
              <div
                role="menu"
                aria-label="Palette de couleurs"
                className={cn(
                  "absolute z-[var(--a-z-dropdown)] w-48 rounded-[18px] border border-[color:var(--a-border-subtle)] bg-a-surface-2 p-1.5 shadow-[var(--a-shadow-panel)]",
                  expanded
                    ? "right-0 top-[calc(100%+0.5rem)]"
                    : "left-full top-0 ml-2",
                )}
              >
                {PALETTES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={palette === p.id}
                    onClick={() => applyPalette(p.id)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] text-a-fg transition-colors hover:bg-a-surface-3"
                  >
                    <PaletteRing id={p.id} className="scale-110" />
                    <span className="flex-1 font-medium">{p.label}</span>
                    {palette === p.id ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
                    ) : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  function NavBody({ mobile = false }: { mobile?: boolean }) {
    const expanded = mobile || !railCollapsed;
    const repair =
      systemFromRegistry.find((m) => m.key === "repair") ?? null;
    const settingsMod =
      systemFromRegistry.find((m) => m.key === "settings") ?? null;

    return (
      <div className="flex h-full min-h-0 flex-col gap-2">
        <div className={cn("flex gap-1", expanded && "items-stretch")}>
          <div className="min-w-0 flex-1">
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
            <SystemLink
              href="/editor"
              label="Éditeur graphique"
              icon={PencilLine}
              expanded={expanded}
            />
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
          aria-label="Fermer le menu"
          onClick={() => setMobileNavOpen(false)}
        />
      ) : null}

      <aside
        id="shell-sidebar"
        className={cn(
          "a-sidebar hidden h-full min-h-0 shrink-0 flex-col md:flex",
          "transition-[width] duration-200 ease-out motion-reduce:transition-none",
          widthClass,
        )}
        onMouseEnter={onSidebarEnter}
        onMouseLeave={onSidebarLeave}
      >
        <NavBody />
      </aside>

      <aside
        id="shell-sidebar-mobile"
        aria-hidden={!mobileOpen}
        className={cn(
          "a-sidebar fixed top-[4.25rem] bottom-2 left-2 z-[var(--a-z-dropdown)] flex w-[min(18rem,calc(100vw-1rem))] flex-col rounded-[26px] bg-[var(--a-shell)] p-2 shadow-[var(--a-shadow-panel)] md:hidden",
          "transition-transform duration-200 ease-out",
          mobileOpen
            ? "translate-x-0"
            : "pointer-events-none -translate-x-[110%]",
        )}
      >
        <NavBody mobile />
      </aside>
    </>
  );
}

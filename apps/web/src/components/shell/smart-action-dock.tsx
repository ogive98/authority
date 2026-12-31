"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, type MouseEvent } from "react";
import {
  Orbit,
  Package,
  PanelRightClose,
  PanelRightOpen,
  PlusCircle,
  RefreshCw,
  ShoppingCart,
  Users,
  Wifi,
  WifiOff,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { resolveDockActions, type ActionDefinition } from "@/lib/action-registry";
import { resolvePinnedSmartActions } from "@/lib/smart-actions-pins";
import { HOME_WIDGETS } from "@/lib/widget-catalog";
import { useCountUp } from "@/hooks/use-count-up";
import { useMeGrants } from "@/hooks/use-me-grants";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { useMonitorSnapshot } from "@/hooks/use-monitor-snapshot";
import { usePrefsStore } from "@/stores/prefs-store";
import { useShellStore } from "@/stores/shell-store";
import { useHydratedLocale, useShellT } from "@/stores/locale-store";
import { useThunderCcPowerStore } from "@/stores/thunder-cc-power-store";
import { cn } from "@/lib/utils";
import {
  personalityForFeature,
  resolveFeatureIcon,
} from "./icon-personality";

const SIDEBAR_STROKE = 1.5;

function dockIconFor(action: ActionDefinition): LucideIcon {
  const fromFeature = resolveFeatureIcon(action.id, action.label);
  if (fromFeature) return fromFeature;
  const hay = `${action.id} ${action.moduleId ?? ""} ${action.href ?? ""}`.toLowerCase();
  if (/sales|order|commande/.test(hay)) return ShoppingCart;
  if (/product|sku|catalogue/.test(hay)) return Package;
  if (/customer|client|party|hr|user/.test(hay)) return Users;
  if (/invent|stock|lot/.test(hay)) return Package;
  if (/ai|intel|spark/.test(hay)) return Orbit;
  if (/home|nav-home|dashboard/.test(hay)) return Zap;
  return PlusCircle;
}

function WifiIndicator({ online }: { online: boolean }) {
  const { t } = useShellT();
  const [phase, setPhase] = useState<"scan" | "ready">("scan");

  useEffect(() => {
    setPhase("scan");
    const id = window.setTimeout(() => setPhase("ready"), 1400);
    return () => window.clearTimeout(id);
  }, []);

  if (phase === "scan") {
    return (
      <span
        className="inline-flex items-center justify-center text-a-fg-subtle"
        title={t("wifiScanning")}
      >
        <Wifi className="h-4 w-4 animate-pulse" strokeWidth={SIDEBAR_STROKE} />
      </span>
    );
  }

  if (!online) {
    return (
      <span
        className="inline-flex items-center justify-center text-[var(--a-danger)]"
        title={t("wifiOffline")}
      >
        <WifiOff className="h-4 w-4" strokeWidth={SIDEBAR_STROKE} />
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center justify-center text-[var(--a-success)]"
      title={t("wifiOnline")}
    >
      <Wifi className="h-4 w-4" strokeWidth={SIDEBAR_STROKE} />
    </span>
  );
}

/** Sync arrows only — no surrounding disc (D294). */
function SyncGlyph({ active }: { active: boolean }) {
  const { t } = useShellT();
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center",
        active ? "text-a-accent" : "text-a-fg-muted",
      )}
      title={active ? t("syncActive") : t("syncIdle")}
    >
      <RefreshCw
        className={cn("h-4 w-4", active && "animate-spin")}
        strokeWidth={SIDEBAR_STROKE}
      />
    </span>
  );
}

/** Compact iOS-like resource ring. */
function ResourceGauge({
  label,
  ratio,
  detail,
}: {
  label: string;
  ratio: number | null;
  detail?: string;
}) {
  const pct = ratio == null ? null : Math.max(0, Math.min(100, Math.round(ratio * 100)));
  const animatedPct = useCountUp(pct ?? 0);
  const shownPct = pct == null ? null : Math.round(animatedPct);
  const r = 18;
  const c = 2 * Math.PI * r;
  const dash =
    pct == null ? 0 : (Math.max(0, Math.min(100, animatedPct)) / 100) * c;
  const hot = pct != null && pct >= 85;

  return (
    <div
      className="flex flex-col items-center gap-1.5"
      title={detail ?? (pct != null ? `${label} ${pct}%` : label)}
    >
      <svg viewBox="0 0 48 48" className="h-12 w-12" aria-hidden>
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          className="text-a-surface-4"
        />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c - dash}`}
          transform="rotate(-90 24 24)"
          className={cn(hot ? "text-a-warning" : "text-a-accent")}
        />
        <text
          x="24"
          y="27"
          textAnchor="middle"
          fill="var(--a-fg)"
          style={{
            fontFamily: "var(--font-mono), ui-monospace, Menlo, Consolas, monospace",
            fontSize: 13,
            fontWeight: 600,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {shownPct == null ? "—" : shownPct}
        </text>
      </svg>
      <span className="text-[length:var(--a-text-xs)] font-medium uppercase tracking-[0.08em] text-a-fg-subtle">
        {label}
      </span>
    </div>
  );
}

function ThunderBoltIcon({ className }: { className?: string }) {
  return (
    <span className={cn("a-thunder-bolt relative inline-flex", className)} aria-hidden>
      <Zap
        className="h-5 w-5 text-a-accent"
        strokeWidth={1.75}
        fill="currentColor"
        fillOpacity={0.28}
      />
    </span>
  );
}

function ActionTile({
  action,
  collapsed,
}: {
  action: ActionDefinition;
  collapsed: boolean;
}) {
  if (!action.href) return null;
  const Icon = dockIconFor(action);
  const personality = personalityForFeature(action.id, action.label);
  const shortcut = action.shortcut
    ? action.shortcut.keys.join("+")
    : null;

  if (collapsed) {
    return (
      <Link
        href={action.href}
        prefetch={false}
        title={action.label}
        className="inline-flex size-9 items-center justify-center rounded-full bg-a-surface-3 text-a-fg transition-colors hover:bg-a-accent hover:text-a-accent-fg"
      >
        <Icon
          className={cn("h-4 w-4", personality.colorClass)}
          strokeWidth={SIDEBAR_STROKE}
          aria-hidden
        />
      </Link>
    );
  }

  return (
    <Link
      href={action.href}
      prefetch={false}
      className="group flex w-full items-center gap-2.5 rounded-full px-1.5 py-1 text-left transition-colors hover:bg-a-surface-3"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-a-surface-3">
        <Icon
          className={cn("h-4 w-4", personality.colorClass)}
          strokeWidth={SIDEBAR_STROKE}
          aria-hidden
        />
      </span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium tracking-[-0.01em] text-a-fg">
        {action.label}
      </span>
      {shortcut ? (
        <span className="a-mono shrink-0 rounded-full bg-a-surface-3 px-1.5 py-0.5 text-[10px] text-a-fg-subtle">
          {shortcut}
        </span>
      ) : null}
    </Link>
  );
}

/**
 * Smart Action Dock — pinned features · gauges · Thunder (D294).
 */
export function SmartActionDock() {
  const { t } = useShellT();
  const router = useRouter();
  const requestBoot = useThunderCcPowerStore((s) => s.requestBoot);
  const selectedModuleId = useShellStore((s) => s.selectedModuleId);
  const dockCollapsed = useShellStore((s) => s.dockCollapsed);
  const setDockCollapsed = useShellStore((s) => s.setDockCollapsed);
  const dockTab = useShellStore((s) => s.dockTab);
  const setDockTab = useShellStore((s) => s.setDockTab);
  const dockMobileOpen = useShellStore((s) => s.dockMobileOpen);
  const setDockMobileOpen = useShellStore((s) => s.setDockMobileOpen);
  const smartActionIds = usePrefsStore((s) => s.smartActionIds);
  const { data: registry } = useMeRegistry();
  const { grants } = useMeGrants();
  const locale = useHydratedLocale();
  const panelId = useId();
  const monitor = useMonitorSnapshot();
  const [netOnline, setNetOnline] = useState(true);

  function openThunderCore(e: MouseEvent) {
    e.preventDefault();
    requestBoot();
    router.push("/thunder");
  }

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

  const unique = useMemo(() => {
    const pinned = resolvePinnedSmartActions(registry, smartActionIds, locale);
    if (pinned.length > 0) return pinned;
    const { primary, shortcuts } = resolveDockActions(
      registry,
      selectedModuleId,
      5,
      locale,
      grants,
    );
    const tiles = [primary, ...shortcuts].filter(Boolean) as ActionDefinition[];
    return tiles.filter(
      (a, i, arr) => arr.findIndex((x) => x.id === a.id) === i,
    );
  }, [registry, smartActionIds, selectedModuleId, locale, grants]);

  const snap = monitor.data;
  // Without the monitoring grant the snapshot is never polled: fall back to
  // the browser connectivity instead of showing a false offline indicator.
  const canMonitor = grants == null || grants.has("system_monitoring.view");
  const platformOk = canMonitor ? !!(snap?.db.ok && netOnline) : netOnline;
  const syncing =
    monitor.isFetching ||
    (snap != null && (snap.jobs.running > 0 || snap.pressure.shedP4));
  const jobsRatio =
    snap == null
      ? null
      : Math.min(
          1,
          (snap.jobs.running + snap.jobs.pending) /
            Math.max(1, snap.jobs.running + snap.jobs.pending + 4),
        );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key !== "/") return;
      e.preventDefault();
      setDockMobileOpen(!useShellStore.getState().dockMobileOpen);
      setDockCollapsed(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setDockCollapsed, setDockMobileOpen]);

  useEffect(() => {
    if (!dockMobileOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDockMobileOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dockMobileOpen, setDockMobileOpen]);

  const body = (
    <div
      className={cn(
        "a-ios-scroll flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-3",
        dockCollapsed && "items-center px-1.5",
      )}
    >
      <div
        className={cn(
          "flex gap-2",
          dockCollapsed ? "flex-col items-center" : "items-start justify-between",
        )}
      >
        <div className="min-w-0 flex-1 space-y-3">
          <div
            className={cn(
              "flex items-center gap-2",
              dockCollapsed && "flex-col gap-2",
            )}
            title={platformOk ? t("online") : t("wifiOffline")}
          >
            <WifiIndicator online={platformOk} />
            <SyncGlyph active={syncing} />
          </div>

          {!dockCollapsed ? (
            <div
              className="grid grid-cols-3 gap-2 rounded-[18px] bg-a-surface-3 px-2 py-2.5"
              aria-label={t("resources")}
            >
              <ResourceGauge
                label="CPU"
                ratio={snap?.cpu.usageRatio ?? null}
              />
              <ResourceGauge
                label="RAM"
                ratio={snap?.ram.usageRatio ?? null}
              />
              <ResourceGauge
                label="Jobs"
                ratio={jobsRatio}
                detail={
                  snap
                    ? `${snap.jobs.running}/${snap.jobs.pending}`
                    : undefined
                }
              />
            </div>
          ) : snap ? (
            <ResourceGauge
              label="CPU"
              ratio={snap.cpu.usageRatio ?? null}
            />
          ) : null}
        </div>
        <button
          type="button"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-a-fg-muted transition-colors hover:bg-a-surface-3 hover:text-a-fg"
          aria-label={dockCollapsed ? t("expandDock") : t("collapseDock")}
          onClick={() => setDockCollapsed(!dockCollapsed)}
        >
          {dockCollapsed ? (
            <PanelRightOpen className="h-4 w-4" strokeWidth={1.5} />
          ) : (
            <PanelRightClose className="h-4 w-4" strokeWidth={1.5} />
          )}
        </button>
      </div>

      {!dockCollapsed ? (
        <div role="tablist" aria-label={t("dockTabs")} className="a-c-dock-tabs">
          <button
            type="button"
            role="tab"
            id={`${panelId}-tab-actions`}
            aria-selected={dockTab === "actions"}
            aria-controls={`${panelId}-panel-actions`}
            className="a-c-dock-tab"
            onClick={() => setDockTab("actions")}
          >
            {t("dockTabActions")}
          </button>
          <button
            type="button"
            role="tab"
            id={`${panelId}-tab-widgets`}
            aria-selected={dockTab === "widgets"}
            aria-controls={`${panelId}-panel-widgets`}
            className="a-c-dock-tab"
            onClick={() => setDockTab("widgets")}
          >
            {t("dockTabWidgets")}
          </button>
        </div>
      ) : null}

      {!dockCollapsed && dockTab === "widgets" ? (
        <div
          role="tabpanel"
          id={`${panelId}-panel-widgets`}
          aria-labelledby={`${panelId}-tab-widgets`}
          className="flex flex-col gap-1.5"
        >
          {HOME_WIDGETS.map((w) => (
            <Link
              key={w.id}
              href="/"
              prefetch={false}
              className="a-c-widget-item"
            >
              <span className="text-[length:var(--a-text-sm)] font-medium">
                {w.title}
              </span>
              <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                {w.description}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div
          role={dockCollapsed ? undefined : "tabpanel"}
          id={dockCollapsed ? undefined : `${panelId}-panel-actions`}
          aria-labelledby={dockCollapsed ? undefined : `${panelId}-tab-actions`}
          className="contents"
        >
          {!dockCollapsed ? (
            <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-a-fg-subtle">
              {t("smartActions")}
            </p>
          ) : null}

          <div
            className={cn(
              "flex flex-col gap-0.5",
              dockCollapsed && "items-center",
            )}
          >
            {unique.length === 0 && !dockCollapsed ? (
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {t("kpiEmpty")}
              </p>
            ) : (
              unique.map((a) => (
                <ActionTile key={a.id} action={a} collapsed={dockCollapsed} />
              ))
            )}
          </div>
        </div>
      )}

      <div className="mt-auto">
        {!dockCollapsed ? (
          <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-a-fg-subtle">
            {t("system")}
          </p>
        ) : null}
        <ul className={cn(dockCollapsed && "flex flex-col items-center")}>
          <li>
            <a
              href="/thunder"
              onClick={openThunderCore}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-full px-1.5 py-1 text-left text-a-fg transition-colors hover:bg-a-surface-3",
                dockCollapsed && "justify-center px-1",
              )}
              aria-label={t("thunderCoreOpen")}
              title={t("thunderCoreHint")}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-a-surface-3">
                <ThunderBoltIcon />
              </span>
              {!dockCollapsed ? (
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium tracking-[-0.01em]">
                    {t("thunderCore")}
                  </span>
                  <span className="block truncate text-[10px] text-a-fg-subtle">
                    Command Center
                  </span>
                </span>
              ) : null}
            </a>
          </li>
        </ul>
      </div>
    </div>
  );

  return (
    <>
      <aside
        id={panelId}
        aria-label={t("smartActions")}
        data-constitution=""
        className={cn(
          "a-c-dock relative hidden h-full shrink-0 flex-col overflow-hidden rounded-[22px] bg-a-surface-2 xl:flex",
          "transition-[width] duration-200 ease-out",
          dockCollapsed ? "w-[3.75rem] is-collapsed" : "w-[17rem]",
        )}
      >
        {body}
      </aside>

      <a
        href="/thunder"
        onClick={openThunderCore}
        className="fixed right-4 bottom-20 z-[var(--a-z-sticky)] inline-flex h-12 w-12 items-center justify-center rounded-[var(--a-radius-sm)] border border-[color:var(--a-border-subtle)] bg-a-surface-2 text-a-accent shadow-[var(--a-shadow-card)] md:hidden"
        aria-label={t("thunderCoreOpen")}
        title={t("thunderCore")}
      >
        <ThunderBoltIcon />
      </a>

      {dockMobileOpen ? (
        <div
          id="shell-dock-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={t("smartActions")}
          className="fixed inset-0 z-[var(--a-z-modal)] xl:hidden"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label={t("close")}
            onClick={() => setDockMobileOpen(false)}
          />
          <div
            data-constitution=""
            className="a-card absolute inset-x-0 bottom-0 max-h-[75dvh] overflow-hidden rounded-t-[var(--a-radius-lg)] border-t border-[color:var(--a-border-subtle)] shadow-[var(--a-shadow-panel)]"
          >
            <MobileDockBody onClose={() => setDockMobileOpen(false)} />
          </div>
        </div>
      ) : null}
    </>
  );
}

function MobileDockBody({ onClose }: { onClose: () => void }) {
  const { t } = useShellT();
  const router = useRouter();
  const requestBoot = useThunderCcPowerStore((s) => s.requestBoot);
  const selectedModuleId = useShellStore((s) => s.selectedModuleId);
  const smartActionIds = usePrefsStore((s) => s.smartActionIds);
  const { data: registry } = useMeRegistry();
  const { grants } = useMeGrants();
  const locale = useHydratedLocale();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const tiles = useMemo(() => {
    const pinned = resolvePinnedSmartActions(registry, smartActionIds, locale);
    if (pinned.length > 0) return pinned;
    const { primary, shortcuts } = resolveDockActions(
      registry,
      selectedModuleId,
      8,
      locale,
      grants,
    );
    return [primary, ...shortcuts].filter(Boolean) as ActionDefinition[];
  }, [registry, smartActionIds, selectedModuleId, locale, grants]);

  if (!mounted) return null;

  return (
    <div className="a-ios-scroll flex max-h-[75dvh] flex-col gap-2 overflow-y-auto p-4 pb-8">
      <div className="mx-auto mb-1 h-1 w-10 rounded-sm bg-a-surface-4" />
      <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-a-fg-subtle">
        {t("smartActions")}
      </p>
      {tiles.map((a) =>
        a.href ? (
          <ActionTile key={a.id} action={a} collapsed={false} />
        ) : null,
      )}
      <p className="mt-2 text-[10px] font-medium uppercase tracking-[0.12em] text-a-fg-subtle">
        {t("system")}
      </p>
      <a
        href="/thunder"
        onClick={(e) => {
          e.preventDefault();
          onClose();
          requestBoot();
          router.push("/thunder");
        }}
        className="flex w-full items-center gap-2.5 rounded-full px-1.5 py-1 text-left text-a-fg transition-colors hover:bg-a-surface-3"
        aria-label={t("thunderCoreOpen")}
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-a-surface-3">
          <ThunderBoltIcon />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium tracking-[-0.01em]">
            {t("thunderCore")}
          </span>
          <span className="block truncate text-[10px] text-a-fg-subtle">
            Command Center
          </span>
        </span>
      </a>
      <button
        type="button"
        className="mt-2 rounded-md bg-a-surface-3 px-3 py-2 text-[length:var(--a-text-sm)] text-a-fg"
        onClick={onClose}
      >
        {t("close")}
      </button>
    </div>
  );
}

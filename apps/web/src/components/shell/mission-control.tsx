"use client";

import dynamic from "next/dynamic";
import { tipsForPage } from "@/lib/tips-catalog";
import { useShellStore } from "@/stores/shell-store";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { resolveModuleView } from "@/lib/registry";
import { useShellT } from "@/stores/locale-store";
import { useUiT } from "@/lib/i18n/route-labels";
import { cn } from "@/lib/utils";
import { ALazySlot } from "@/components/a/a-lazy-slot";
import { ASkeleton } from "@/components/a/a-skeleton";
import { ModuleInsights } from "@/components/analytics/module-insights";
import { HeroContextWidget, HomeKpiStrip } from "./home-widgets";
import { HomeDeliveryWidget } from "./home-delivery-widget";
import { ModuleFeaturePills } from "./module-feature-pills";

const DeferredAi = dynamic(
  () =>
    import("./home-widgets-deferred").then((m) => ({
      default: m.AiPanelWidget,
    })),
  { ssr: false, loading: () => <ASkeleton lines={3} /> },
);
const DeferredTreasury = dynamic(
  () =>
    import("./home-widgets-deferred").then((m) => ({
      default: m.TreasuryWidget,
    })),
  { ssr: false, loading: () => <ASkeleton lines={4} /> },
);
const DeferredBackup = dynamic(
  () =>
    import("./home-widgets-deferred").then((m) => ({
      default: m.BackupStatusWidget,
    })),
  { ssr: false, loading: () => <ASkeleton lines={4} /> },
);

function renderTipBody(
  body: string,
  max: number,
  t: (s: string) => string,
): string {
  const value = t(body);
  return value.length > max ? `${value.slice(0, max - 3)}…` : value;
}

function WidgetChrome({
  title,
  children,
  className,
  accent,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
  accent?: boolean;
}) {
  return (
    <section
      className={cn(
        "a-glass-card a-stagger-in p-4 md:p-5",
        accent &&
          "ring-1 ring-[color-mix(in_oklab,var(--a-accent)_35%,transparent)]",
        className,
      )}
    >
      {title ? (
        <h3 className="mb-3 text-[length:var(--a-text-lg)] font-medium tracking-[-0.01em] text-a-fg">
          {title}
        </h3>
      ) : null}
      {children}
    </section>
  );
}

/**
 * Mission Control — D294 layout.
 * Hero → fonctionnalités (pills animées) → pilotage du module → widgets utiles.
 */
export function MissionControl({ className }: { className?: string }) {
  const { t } = useShellT();
  const selectedModuleId = useShellStore((s) => s.selectedModuleId);
  const { data: registry } = useMeRegistry();
  const activeModuleId = resolveModuleView(registry, selectedModuleId).moduleKey;
  const tip = tipsForPage("/", activeModuleId, 1)[0] ?? null;
  const ui = useUiT();
  const financeOn = registry.modules.some((m) => m.key === "finance");
  const backupOn = registry.modules.some((m) => m.key === "backup");
  const showTreasury = financeOn && activeModuleId === "finance";
  const showBackup = backupOn && activeModuleId === "backup";
  const isOverview =
    !selectedModuleId ||
    activeModuleId === "home" ||
    activeModuleId === "platform";

  return (
    <div
      data-constitution=""
      className={cn(
        "flex h-full min-h-0 w-full flex-col gap-4 overflow-y-auto p-4 md:gap-5 md:p-6",
        className,
      )}
    >
      <header className="min-w-0">
        <h1 className="a-c-title text-[clamp(1.625rem,2.4vw,1.875rem)] font-semibold tracking-[-0.03em] text-a-fg">
          {t("missionControl")}
        </h1>
        <p className="mt-1 text-[length:var(--a-text-md)] text-a-fg-muted">
          {t("operationalOverview")}
        </p>
      </header>

      <HeroContextWidget />

      <ModuleFeaturePills moduleKey={activeModuleId} />

      {isOverview ? (
        <HomeKpiStrip />
      ) : (
        <ModuleInsights module={activeModuleId} />
      )}

      {isOverview || activeModuleId === "delivery" ? (
        <HomeDeliveryWidget />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
        <WidgetChrome title={t("widgetAi")} accent>
          <ALazySlot name={t("widgetAi")} strategy="viewport" skeletonLines={3}>
            <DeferredAi />
          </ALazySlot>
        </WidgetChrome>

        {showTreasury ? (
          <WidgetChrome title={t("widgetTreasury")}>
            <ALazySlot name={t("widgetTreasury")} strategy="viewport">
              <DeferredTreasury />
            </ALazySlot>
          </WidgetChrome>
        ) : showBackup ? (
          <WidgetChrome title={t("widgetBackup")}>
            <ALazySlot name={t("widgetBackup")} strategy="viewport">
              <DeferredBackup />
            </ALazySlot>
          </WidgetChrome>
        ) : tip ? (
          <aside className="a-glass-card a-stagger-in p-4 md:p-5">
            <h3 className="mb-3 text-[length:var(--a-text-lg)] font-medium tracking-[-0.01em] text-a-fg">
              {t("tipPrefix")}
            </h3>
            <p className="text-[length:var(--a-text-sm)] leading-relaxed text-a-fg-muted">
              <span className="font-medium text-a-fg">{ui.t(tip.title)}</span>
              {tip.body ? ` — ${renderTipBody(tip.body, 180, ui.t)}` : null}
            </p>
          </aside>
        ) : null}
      </div>
    </div>
  );
}

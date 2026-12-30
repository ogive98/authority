import type { ReactNode } from "react";
import { ASkipLink } from "@/components/a/a-skip-link";
import { CommandPaletteHost } from "./command-palette-host";
import { NotificationsHost } from "./notifications-host";
import { ShellBreadcrumbs } from "./breadcrumbs";
import { ShellHeader } from "./header";
import { ShellBackdrop } from "./shell-backdrop";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { ShellSidebar } from "./sidebar";
import { PrefsHydrator } from "./prefs-hydrator";
import { SyncModuleFromRoute } from "./sync-module-from-route";
import { ShellMain } from "./shell-main";
import { FloatingToolbox } from "./floating-toolbox";
import { SmartActionDock } from "./smart-action-dock";
import { OpsRouteGate } from "./ops-route-gate";
import { ThunderCcBootOverlay } from "@/components/thunder/thunder-cc-boot-overlay";

/**
 * Graphite shell — page grise + coque arrondie (36px), topbar en pilules,
 * rail en cartes flottantes, zone principale.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="a-canvas a-shell-stage uic-shell relative isolate flex h-dvh overflow-hidden text-a-fg">
      <ShellBackdrop />
      <SyncModuleFromRoute />
      <PrefsHydrator />
      <CommandPaletteHost />
      <NotificationsHost />
      <ThunderCcBootOverlay />
      <ASkipLink />
      <div className="a-shell-frame a-c-frame relative mx-auto flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
        <ShellHeader />
        <div className="a-c-body flex min-h-0 flex-1 overflow-hidden gap-2.5 pb-12 md:pb-0">
          <ShellSidebar />
          <div className="a-c-main flex min-h-0 min-w-0 flex-1 flex-col">
            <ShellBreadcrumbs />
            <ShellMain>
              <OpsRouteGate>{children}</OpsRouteGate>
            </ShellMain>
          </div>
          <SmartActionDock />
        </div>
      </div>
      <FloatingToolbox />
      <MobileBottomNav />
    </div>
  );
}

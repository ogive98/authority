"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { longestMatchingFeature } from "@/lib/ops-route-block";
import { rootModuleKey } from "@/lib/registry";
import { useShellStore } from "@/stores/shell-store";

/**
 * Keep rail selection in sync with the URL via registry feature hrefs (D294 Track E).
 * No hardcoded module pathname map — catalog/activation stay on `/me/registry`.
 */
export function SyncModuleFromRoute() {
  const pathname = usePathname() ?? "/";
  const setSelectedModuleId = useShellStore((s) => s.setSelectedModuleId);
  const { unfiltered } = useMeRegistry();

  useEffect(() => {
    // Launchpad — sidebar owns selection so Mission Control shows that module’s apps.
    if (pathname === "/" || pathname === "") {
      return;
    }

    // Chrome routes outside module feature hrefs.
    if (pathname.startsWith("/help")) {
      return;
    }
    if (pathname.startsWith("/settings")) {
      if (unfiltered.modules.some((m) => m.key === "settings")) {
        setSelectedModuleId("settings");
      }
      return;
    }
    if (pathname.startsWith("/account") || pathname.startsWith("/users")) {
      // Identité regroupée sous Paramètres (D334)
      if (unfiltered.modules.some((m) => m.key === "settings")) {
        setSelectedModuleId("settings");
      }
      return;
    }

    const search = typeof window !== "undefined" ? window.location.search : "";
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const match = longestMatchingFeature(unfiltered, {
      pathname,
      search,
      hash,
    });
    if (match) {
      // Grouped sub-module routes keep their parent hub active in the rail.
      setSelectedModuleId(rootModuleKey(unfiltered, match.moduleKey));
      return;
    }

    // `/m/:moduleKey/...` deep links when feature hrefs are sparse.
    if (pathname.startsWith("/m/")) {
      const key = pathname.split("/")[2];
      if (key && unfiltered.modules.some((m) => m.key === key)) {
        setSelectedModuleId(rootModuleKey(unfiltered, key));
      }
    }
  }, [pathname, unfiltered, setSelectedModuleId]);

  return null;
}

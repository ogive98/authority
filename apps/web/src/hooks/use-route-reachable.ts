"use client";

import { useCallback } from "react";
import { useMeRegistry } from "@/hooks/use-me-registry";
import {
  resolveOpsRouteBlock,
  resolveRegistryRouteBlock,
} from "@/lib/ops-route-block";
import { usePrefsStore } from "@/stores/prefs-store";
import { useShellStore } from "@/stores/shell-store";

/**
 * Same gates as OpsRouteGate (D208 / D294 Track E) for links rendered inside
 * pages: a target the gate would block must not be offered as a link.
 */
export function useRouteReachable(): (href: string) => boolean {
  const { unfiltered, isSuccess, isPlaceholderData } = useMeRegistry();
  const ghostEnabled = useShellStore((s) => s.ghostEnabled);
  const patchEnabled = useShellStore((s) => s.patchEnabled);
  const prefs = usePrefsStore((s) => s.opsVisibility);
  const registryReady = isSuccess && !isPlaceholderData;

  return useCallback(
    (href: string): boolean => {
      let url: URL;
      try {
        url = new URL(href, "http://authority.local");
      } catch {
        return false;
      }
      const loc = { pathname: url.pathname, search: url.search, hash: url.hash };
      if (
        resolveOpsRouteBlock(loc, unfiltered, {
          ghostEnabled,
          patchEnabled,
          prefs,
        })
      ) {
        return false;
      }
      if (registryReady && resolveRegistryRouteBlock(loc, unfiltered)) {
        return false;
      }
      return true;
    },
    [unfiltered, registryReady, ghostEnabled, patchEnabled, prefs],
  );
}

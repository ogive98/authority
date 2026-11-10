"use client";

import { useShellStore } from "@/stores/shell-store";

/**
 * Ops mode visual tints — PATCH / GHOST (D162).
 * Never capture clicks. Never bypass permissions.
 */
export function OpsModeOverlays() {
  const patch = useShellStore((s) => s.patchEnabled);
  const ghost = useShellStore((s) => s.ghostEnabled);

  return (
    <>
      {patch ? (
        <div
          className="pointer-events-none fixed inset-0 z-[calc(var(--a-z-spectre)-1)]"
          style={{
            background:
              "color-mix(in srgb, var(--a-warning) 8%, transparent)",
          }}
          aria-hidden
          data-patch="on"
        />
      ) : null}
      {ghost ? (
        <div
          className="a-ghost-overlay pointer-events-none fixed inset-0 z-[calc(var(--a-z-spectre)-2)]"
          aria-hidden
          data-ghost="on"
        />
      ) : null}
    </>
  );
}

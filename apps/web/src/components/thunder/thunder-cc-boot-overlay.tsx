"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useWindowLayer } from "@/components/a/a-window-engine";
import { useUiT } from "@/lib/i18n/route-labels";
import { useThunderCcPowerStore } from "@/stores/thunder-cc-power-store";
import { cn } from "@/lib/utils";

/**
 * Boot chrome for Thunder Command Center — non-dismissable window on the shared
 * window engine (veil, glass panel, scroll lock, focus trap).
 * Horizontal gauge (download-style) while CC wakes from sleep.
 */
export function ThunderCcBootOverlay() {
  const { t } = useUiT();
  const power = useThunderCcPowerStore((s) => s.power);
  const progress = useThunderCcPowerStore((s) => s.progress);
  const label = useThunderCcPowerStore((s) => s.label);
  const open = power === "booting";
  const layer = useWindowLayer(open);

  if (!open) return null;

  const pct = Math.max(0, Math.min(100, progress));

  return (
    <Dialog.Root open={open} onOpenChange={() => {}}>
      <Dialog.Portal>
        <Dialog.Overlay
          className="a-glass-veil fixed inset-0"
          style={layer.style}
        />
        <Dialog.Content
          className="a-glass-strong fixed top-1/2 left-1/2 w-[min(100%-2rem,28rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[var(--a-radius-lg)] p-5 focus:outline-none"
          style={layer.style}
          data-window-layer="modal"
          aria-busy="true"
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <Dialog.Title className="sr-only">
            {t("Démarrage Thunder Core")}
          </Dialog.Title>
          <Dialog.Description className="sr-only">
            {label || t("Démarrage Command Center…")}
          </Dialog.Description>

          <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="space-y-4"
          >
            <div className="space-y-1 text-center">
              <p className="text-[length:var(--a-text-md)] font-medium tracking-[-0.02em] text-a-fg">
                {t("Thunder Core")}
              </p>
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                {label || t("Démarrage Command Center…")}
              </p>
            </div>

            <div className="space-y-2">
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-a-surface-3"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
              >
                <div
                  className={cn(
                    "h-full rounded-full bg-a-accent transition-[width] duration-300 ease-out",
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                <span>{t("Command Center")}</span>
                <span className="a-tabular">{pct}%</span>
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { AButton } from "@/components/a/a-button";
import {
  AWindowProgress,
  useWindowFocusRestore,
  useWindowLayer,
} from "@/components/a/a-window-engine";
import { useUiT } from "@/lib/i18n/route-labels";
import { cn } from "@/lib/utils";

export type ADialogSize = "sm" | "md" | "lg";

export type ADialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Small uppercase label above the title (e.g. "Re-authentification"). */
  eyebrow?: string;
  children?: ReactNode;
  footer?: ReactNode;
  size?: ADialogSize;
  /** Show close icon (top-right). Default true. */
  showClose?: boolean;
  /** Show the indeterminate loading bar at the top of the window. Default false. */
  loading?: boolean;
  /** Allow dismissal (Escape, overlay, close). Default true. */
  dismissible?: boolean;
  className?: string;
};

const SIZE_CLASS: Record<ADialogSize, string> = {
  sm: "w-[min(100%-2rem,24rem)]",
  md: "w-[min(100%-2rem,32rem)]",
  lg: "w-[min(100%-2rem,42rem)]",
};

/**
 * General modal on the shared window engine (stack, veil, focus trap+restore,
 * Escape, scroll lock, loading bar). Risk/idempotent confirms → `AConfirmDialog`.
 */
export function ADialog({
  open,
  onOpenChange,
  title,
  description,
  eyebrow,
  children,
  footer,
  size = "md",
  showClose = true,
  loading = false,
  dismissible = true,
  className,
}: ADialogProps) {
  const { t } = useUiT();
  const layer = useWindowLayer(open);
  const focus = useWindowFocusRestore();

  function requestOpenChange(next: boolean) {
    if (!next && !dismissible) return;
    onOpenChange(next);
  }

  return (
    <Dialog.Root open={open} onOpenChange={requestOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          className="a-glass-veil a-window-veil-in fixed inset-0"
          style={layer.style}
          data-constitution=""
        />
        <Dialog.Content
          className={cn(
            "a-window-panel-in fixed top-1/2 left-1/2 max-h-[min(90vh,40rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden",
            "a-glass-strong flex flex-col rounded-[var(--a-radius-lg)] p-5 focus:outline-none",
            SIZE_CLASS[size],
            className,
          )}
          style={layer.style}
          data-window-layer="modal"
          data-constitution=""
          aria-busy={loading || undefined}
          {...focus}
          onEscapeKeyDown={(event) => {
            if (!dismissible) event.preventDefault();
          }}
        >
          {loading ? <AWindowProgress label={t("Chargement")} /> : null}
          <div className="flex shrink-0 items-start justify-between gap-3">
            <div className="min-w-0">
              {eyebrow ? (
                <p className="mb-1 text-[length:var(--a-text-xs)] font-semibold text-a-danger-fg">
                  {t(eyebrow)}
                </p>
              ) : null}
              <Dialog.Title className="truncate text-[length:var(--a-text-lg)] font-medium tracking-[var(--a-tracking-title)]">
                {t(title)}
              </Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                  {t(description)}
                </Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">
                  {t(title)}
                </Dialog.Description>
              )}
            </div>
            {showClose ? (
              <AButton
                type="button"
                variant="ghost"
                size="sm"
                aria-label={t("Fermer")}
                className="shrink-0"
                disabled={!dismissible}
                onClick={() => requestOpenChange(false)}
              >
                <X className="size-4" aria-hidden />
              </AButton>
            ) : null}
          </div>

          {children ? (
            <div className="mt-4 min-h-0 flex-1 overflow-y-auto">{children}</div>
          ) : null}

          {footer ? (
            <div className="mt-5 flex shrink-0 flex-wrap justify-end gap-2">
              {footer}
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

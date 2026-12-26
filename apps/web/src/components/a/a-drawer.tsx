"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import {
  AWindowProgress,
  useWindowFocusRestore,
  useWindowLayer,
} from "@/components/a/a-window-engine";
import { cn } from "@/lib/utils";

export type ADrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Optional footer actions */
  footer?: ReactNode;
  /** Show the indeterminate loading bar at the top of the drawer. Default false. */
  loading?: boolean;
  className?: string;
};

/** Right-side fiche drawer on the shared window engine. */
export function ADrawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  loading = false,
  className,
}: ADrawerProps) {
  const layer = useWindowLayer(open);
  const focus = useWindowFocusRestore();

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          className="a-glass-veil a-window-veil-in fixed inset-0"
          style={layer.style}
          data-constitution=""
        />
        <Dialog.Content
          className={cn(
            "a-window-drawer-in a-glass-strong fixed inset-y-0 right-0 flex w-full max-w-lg flex-col overflow-hidden",
            "focus:outline-none",
            className,
          )}
          style={layer.style}
          data-window-layer="modal"
          data-constitution=""
          aria-busy={loading || undefined}
          {...focus}
        >
          {loading ? <AWindowProgress /> : null}
          <div className="flex h-14 shrink-0 items-center justify-between px-5">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-[length:var(--a-text-md)] font-medium tracking-[var(--a-tracking-title)]">
                {title}
              </Dialog.Title>
              {description ? (
                <Dialog.Description className="truncate text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {description}
                </Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">
                  Panneau latéral
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close
              className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted hover:bg-a-surface-3 hover:text-a-fg"
              aria-label="Fermer"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </Dialog.Close>
          </div>
          <div className="a-scroll-momentum min-h-0 flex-1 p-5">{children}</div>
          {footer ? (
            <div className="a-card shrink-0 border-t border-[color:var(--a-border-subtle)] px-5 py-4">
              {footer}
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

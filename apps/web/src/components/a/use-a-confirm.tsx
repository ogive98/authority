"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { AConfirmDialog, type ConfirmRisk } from "@/components/a/a-confirm-dialog";

export type AConfirmAskOptions = {
  risk?: ConfirmRisk;
  title?: string;
  consequence: string;
  confirmPhrase?: string;
  confirmLabel?: string;
  cancelLabel?: string;
};

type PendingConfirm = AConfirmAskOptions & { resolve: (ok: boolean) => void };

/**
 * Promise wrapper around `AConfirmDialog`: render `element` once in the
 * component tree, then `if (!(await ask({ ... }))) return;` at call sites.
 * `ask` keeps a stable identity across renders.
 */
export function useAConfirm(): [
  ask: (options: AConfirmAskOptions) => Promise<boolean>,
  element: ReactNode,
] {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);

  const ask = useCallback(
    (options: AConfirmAskOptions) =>
      new Promise<boolean>((resolve) => {
        const entry: PendingConfirm = { ...options, resolve };
        pendingRef.current = entry;
        setPending(entry);
      }),
    [],
  );

  const settle = (ok: boolean) => {
    const cur = pendingRef.current;
    if (!cur) return;
    pendingRef.current = null;
    setPending(null);
    cur.resolve(ok);
  };

  const element = pending ? (
    <AConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) settle(false);
      }}
      risk={pending.risk ?? "generic"}
      title={pending.title}
      consequence={pending.consequence}
      confirmPhrase={pending.confirmPhrase}
      confirmLabel={pending.confirmLabel}
      cancelLabel={pending.cancelLabel}
      onConfirm={() => {
        settle(true);
      }}
    />
  ) : null;

  return [ask, element];
}

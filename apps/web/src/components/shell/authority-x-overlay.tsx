"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCw } from "lucide-react";
import { resolveAuthorityXUrl } from "@/lib/authority-x-summon";
import { useShellT } from "@/stores/locale-store";

const DEFAULT_HEIGHT = 420;
const MIN_HEIGHT = 220;

type LoadState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "error" };

/**
 * AUTHORITY X inside the shell — centered panel over a dimmed, blurred page,
 * same opening grammar as the command palette. The X UI itself is served on
 * loopback and framed with `?embed=1`.
 */
export function AuthorityXOverlay({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useShellT();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [height, setHeight] = useState(DEFAULT_HEIGHT);
  const [attempt, setAttempt] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setHeight(DEFAULT_HEIGHT);
    setState({ status: "loading" });
    void resolveAuthorityXUrl().then((result) => {
      if (cancelled) return;
      setState(
        result.ok
          ? { status: "ready", url: result.url }
          : { status: "error" },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [open, attempt]);

  useEffect(() => {
    if (!open) return;
    function onMessage(event: MessageEvent) {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow)
        return;
      const data = event.data as { type?: unknown; height?: unknown } | null;
      if (data?.type === "authority-x:close") {
        close();
        return;
      }
      if (
        data?.type === "authority-x:resize" &&
        typeof data.height === "number" &&
        Number.isFinite(data.height)
      ) {
        const max = Math.max(MIN_HEIGHT, window.innerHeight - 64);
        setHeight(Math.min(Math.max(data.height, MIN_HEIGHT), max));
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[var(--a-z-modal)]"
      role="dialog"
      aria-modal="true"
      aria-label="AUTHORITY X"
    >
      <button
        type="button"
        aria-label={t("close")}
        onClick={close}
        className="absolute inset-0 h-full w-full cursor-default bg-[rgb(8_10_16/0.55)] backdrop-blur-md"
      />
      <div className="pointer-events-none absolute inset-0 grid place-items-center px-4 py-8">
        <div
          className="pointer-events-auto relative w-[min(100%,30rem)]"
          style={{
            height: state.status === "ready" ? `${height}px` : undefined,
          }}
        >
          {state.status === "ready" ? (
            <iframe
              ref={iframeRef}
              src={`${state.url}/?embed=1`}
              title="AUTHORITY X"
              className="h-full w-full border-0 bg-transparent"
            />
          ) : state.status === "error" ? (
            <div className="a-spotlight-panel a-palette-panel px-5 py-4 text-center">
              <p className="text-[13px] text-a-fg-muted">
                {t("authorityXOffline")}
              </p>
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-a-surface-3 px-3 py-1.5 text-[12px] text-a-fg transition-colors hover:bg-a-surface-4"
              >
                <RotateCw className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />
                {t("authorityXRetry")}
              </button>
            </div>
          ) : (
            <div className="flex justify-center py-12">
              <span
                className="h-6 w-6 animate-spin rounded-full border-2 border-a-surface-4 border-t-a-accent"
                aria-hidden
              />
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import {
  AWindowProgress,
  useLayerFocus,
  useWindowLayer,
} from "@/components/a/a-window-engine";
import { resolveAuthorityXUrl } from "@/lib/authority-x-summon";
import { useShellT } from "@/stores/locale-store";
import { usePrefsStore } from "@/stores/prefs-store";

const DEFAULT_HEIGHT = 420;
const MIN_HEIGHT = 220;

type LoadState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "error" };

/**
 * AUTHORITY X inside the shell — centered panel over the shared window-engine
 * veil. The X UI itself is served on loopback and framed with `?embed=1`.
 */
export function AuthorityXOverlay({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useShellT();
  const router = useRouter();
  const theme = usePrefsStore((s) => s.theme);
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [height, setHeight] = useState(DEFAULT_HEIGHT);
  const [attempt, setAttempt] = useState(0);
  // Keep the document alive across closings: reloading X on every open cost
  // several seconds (bundle + aliases + preferences + device check).
  const [readyUrl, setReadyUrl] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  // X mounts its theme listener after the iframe load event: pass the theme in
  // the URL for the initial paint, then postMessage for later switches.
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const initialThemeRef = useRef(theme);
  const layer = useWindowLayer(open);
  useLayerFocus(open, containerRef);
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  useEffect(() => {
    if (!open) return;
    setHeight(DEFAULT_HEIGHT);
    if (readyUrl) {
      setState({ status: "ready", url: readyUrl });
      return;
    }
    let cancelled = false;
    setState({ status: "loading" });
    void resolveAuthorityXUrl().then((result) => {
      if (cancelled) return;
      if (result.ok) {
        initialThemeRef.current = themeRef.current;
        setReadyUrl(result.url);
        setState({ status: "ready", url: result.url });
      } else {
        setState({ status: "error" });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, attempt, readyUrl]);

  // A reopened panel is the same document: ask X to reset and take focus.
  useEffect(() => {
    if (!open) return;
    const frame = iframeRef.current;
    if (!frame) return;
    const send = () => {
      const post = () => {
        frame.contentWindow?.postMessage({ type: "authority-x:open" }, "*");
        frame.contentWindow?.postMessage(
          { type: "authority-x:theme", theme },
          "*",
        );
      };
      post();
      window.setTimeout(post, 450);
    };
    send();
    frame.addEventListener("load", send);
    return () => frame.removeEventListener("load", send);
  }, [open, readyUrl, theme]);

  useEffect(() => {
    if (!open) return;
    iframeRef.current?.contentWindow?.postMessage(
      { type: "authority-x:theme", theme },
      "*",
    );
  }, [open, theme]);

  useEffect(() => {
    if (!open) return;
    function onMessage(event: MessageEvent) {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow)
        return;
      const data = event.data as {
        type?: unknown;
        height?: unknown;
        path?: unknown;
        url?: unknown;
      } | null;
      if (data?.type === "authority-x:close") {
        close();
        return;
      }
      if (data?.type === "authority-x:navigate") {
        let path =
          typeof data.path === "string" ? data.path : null;
        if (!path && typeof data.url === "string") {
          try {
            const parsed = new URL(data.url);
            path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
          } catch {
            path = null;
          }
        }
        if (path && path.startsWith("/") && !path.startsWith("//")) {
          close();
          router.push(path);
          return;
        }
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
  }, [open, close, router]);

  // Escape only when this layer is on top of the shared window stack.
  useEffect(() => {
    if (!open || !layer.isTop) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, layer.isTop, close]);

  const url = readyUrl ?? (state.status === "ready" ? state.url : null);
  if (!open && !url) return null;

  return createPortal(
    <div
      ref={containerRef}
      tabIndex={-1}
      className="fixed inset-0 outline-none"
      role="dialog"
      aria-modal="true"
      aria-label="AUTHORITY X"
      data-window-layer="modal"
      style={open ? layer.style : { ...layer.style, display: "none" }}
    >
      {open ? (
        <button
          type="button"
          aria-label={t("close")}
          onClick={close}
          className="a-glass-veil absolute inset-0 h-full w-full cursor-default border-0 p-0"
        />
      ) : null}
      <div className="pointer-events-none absolute inset-0 grid place-items-center px-4 py-8">
        <div
          className="pointer-events-auto relative w-[min(100%,30rem)]"
          style={{
            height: url ? `${height}px` : undefined,
          }}
        >
          {url ? (
            <div className="a-glass-strong h-full w-full overflow-hidden rounded-[var(--a-radius-lg)]">
              <iframe
                ref={iframeRef}
                src={`${url}/?embed=1&theme=${initialThemeRef.current}`}
                title="AUTHORITY X"
                className="h-full w-full border-0 bg-transparent"
              />
            </div>
          ) : state.status === "error" ? (
            <div
              role="alert"
              className="a-glass-strong rounded-[var(--a-radius-lg)] px-5 py-4 text-center"
            >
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
            <div className="a-glass-strong relative overflow-hidden rounded-[var(--a-radius-lg)] px-5 py-8">
              <AWindowProgress />
              <div className="flex justify-center">
                <span
                  className="h-6 w-6 animate-spin rounded-full border-2 border-a-surface-4 border-t-a-accent"
                  aria-hidden
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

"use client";

import {
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from "react";
import { useUiT } from "@/lib/i18n/route-labels";
import { cn } from "@/lib/utils";

/**
 * Window engine (Lot 4) — single stack for every secondary window.
 * - stack order → z-index (`--a-z-modal` + 2 per depth) and Échap priority (top only)
 * - modal layers lock background scroll (ref-counted class on `<html>`)
 * - focus: captured at open, restored at close (Radix trigger or not), trapped inside
 * - loading: `AWindowProgress` thin bar at the top of the window
 * - anchored popovers (`modal: false`) join the stack without veil or scroll lock
 */

type WindowLayer = { id: string; modal: boolean };

let layers: WindowLayer[] = [];
const listeners = new Set<() => void>();
const EMPTY: WindowLayer[] = [];

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return layers.length === 0 ? EMPTY : layers;
}

function syncScrollLock() {
  if (typeof document === "undefined") return;
  const locked = layers.some((l) => l.modal);
  document.documentElement.classList.toggle("a-window-lock", locked);
  if (locked && !scrollGuardBound) {
    document.addEventListener("wheel", blockBackgroundScroll, {
      capture: true,
      passive: false,
    });
    document.addEventListener("touchmove", blockBackgroundScroll, {
      capture: true,
      passive: false,
    });
    scrollGuardBound = true;
  } else if (!locked && scrollGuardBound) {
    document.removeEventListener("wheel", blockBackgroundScroll, true);
    document.removeEventListener("touchmove", blockBackgroundScroll, true);
    scrollGuardBound = false;
  }
}

let scrollGuardBound = false;

/** Topmost visible modal layer root (marked `data-window-layer="modal"`). */
function topModalElement(): Element | null {
  let best: Element | null = null;
  let bestZ = Number.NEGATIVE_INFINITY;
  for (const el of document.querySelectorAll('[data-window-layer="modal"]')) {
    if (el.getClientRects().length === 0) continue;
    const z = Number.parseInt(getComputedStyle(el).zIndex, 10);
    const score = Number.isFinite(z) ? z : 0;
    if (score >= bestZ) {
      bestZ = score;
      best = el;
    }
  }
  return best;
}

// Wheel/touch outside the top modal layer never scrolls the background.
function blockBackgroundScroll(event: Event) {
  const top = topModalElement();
  if (!top) return;
  const target = event.target as Node | null;
  if (target && top.contains(target)) return;
  event.preventDefault();
}

function pushLayer(id: string, modal: boolean) {
  if (layers.some((l) => l.id === id)) return;
  layers = [...layers, { id, modal }];
  syncScrollLock();
  emit();
}

function popLayer(id: string) {
  if (!layers.some((l) => l.id === id)) return;
  layers = layers.filter((l) => l.id !== id);
  syncScrollLock();
  emit();
}

/** Layer z-index: base modal token + 2 per stack depth (veil and panel share it). */
export function windowLayerStyle(depth: number): CSSProperties {
  return { zIndex: `calc(var(--a-z-modal) + ${Math.max(0, depth) * 2})` };
}

export type WindowLayerState = {
  id: string;
  depth: number;
  isTop: boolean;
  style: CSSProperties;
};

/**
 * Registers the window in the shared stack while `open` is true.
 * `modal: true` (default) locks background scroll; `modal: false` is an anchored
 * popover (same stack / z-index / Échap priority, no veil and no scroll lock).
 */
export function useWindowLayer(
  open: boolean,
  options?: { modal?: boolean },
): WindowLayerState {
  const id = useId();
  const modal = options?.modal ?? true;
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
  const index = snapshot.findIndex((l) => l.id === id);
  const depth = Math.max(0, index);
  const isTop = index >= 0 && index === snapshot.length - 1;

  useEffect(() => {
    if (!open) return;
    pushLayer(id, modal);
    return () => popLayer(id);
  }, [open, id, modal]);

  return { id, depth, isTop, style: windowLayerStyle(depth) };
}

export type WindowFocusOptions = {
  /** Element focused when the window opens (default: Radix first tabbable). */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Explicit element to focus on close (default: element focused at open). */
  returnFocusRef?: RefObject<HTMLElement | null>;
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
};

function restoreFocus(target: HTMLElement | null) {
  if (!target || !target.isConnected) return;
  // Defer until the close commit (aria-hidden undo, pointer-events) is done.
  requestAnimationFrame(() => {
    if (target.isConnected) target.focus();
  });
}

/**
 * Radix `Dialog.Content` handlers: captures the trigger before Radix moves
 * focus, restores it on close — including controlled dialogs without a
 * `Dialog.Trigger` (Radix would otherwise leave focus on BODY).
 */
export function useWindowFocusRestore(options: WindowFocusOptions = {}) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const returnTo = useRef<HTMLElement | null>(null);

  const onOpenAutoFocus = (event: Event) => {
    const opts = optionsRef.current;
    opts.onOpenAutoFocus?.(event);
    if (event.defaultPrevented) return;
    const active = document.activeElement;
    returnTo.current =
      active instanceof HTMLElement &&
      active !== document.body &&
      active !== document.documentElement
        ? active
        : null;
    const initial = opts.initialFocusRef?.current;
    if (initial) {
      event.preventDefault();
      requestAnimationFrame(() => {
        if (initial.isConnected) initial.focus();
      });
    }
  };

  const onCloseAutoFocus = (event: Event) => {
    const opts = optionsRef.current;
    opts.onCloseAutoFocus?.(event);
    if (event.defaultPrevented) return;
    const explicit = opts.returnFocusRef?.current ?? null;
    const target =
      explicit && explicit.isConnected ? explicit : returnTo.current;
    returnTo.current = null;
    if (!target || !target.isConnected) return;
    event.preventDefault();
    restoreFocus(target);
  };

  return { onOpenAutoFocus, onCloseAutoFocus };
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

function focusableIn(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) =>
      el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility !== "hidden",
  );
}

export type LayerFocusOptions = {
  /** Element focused when the layer opens; default is the container itself. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Element focused on close; default is the element focused at open. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** Set false when the caller manages the initial focus itself. */
  manageInitialFocus?: boolean;
  /** Default true. False for non-modal popovers: Tab may leave, focus is not pulled back. */
  trap?: boolean;
};

/**
 * Focus contract for custom (non-Radix) layers: focus in on open, Tab/Shift+Tab
 * wrap inside the container (modal), focus pulled back if it escapes, trigger
 * restored on close. The container must be focusable (`tabIndex={-1}`).
 */
export function useLayerFocus(
  active: boolean,
  containerRef: RefObject<HTMLElement | null>,
  options: LayerFocusOptions = {},
) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    const opts = optionsRef.current;
    const activeEl = document.activeElement;
    returnTo.current =
      activeEl instanceof HTMLElement &&
      activeEl !== document.body &&
      activeEl !== document.documentElement &&
      !(container && container.contains(activeEl))
        ? activeEl
        : null;

    const initial = opts.initialFocusRef?.current ?? container;
    let frame = 0;
    if (opts.manageInitialFocus !== false) {
      frame = requestAnimationFrame(() => {
        if (initial?.isConnected) initial.focus();
      });
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Tab" || !container) return;
      const items = focusableIn(container);
      if (items.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const current = document.activeElement;
      if (event.shiftKey) {
        if (current === first || current === container || !container.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === last || !container.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    }

    function onFocusIn(event: FocusEvent) {
      if (!container) return;
      const target = event.target as Node | null;
      if (target && container.contains(target)) return;
      // Focus escaped (e.g. Tab out of an embedded iframe): pull it back.
      const fallback = opts.initialFocusRef?.current ?? container;
      if (fallback?.isConnected) fallback.focus();
    }

    const trapped = opts.trap !== false;
    if (trapped) {
      document.addEventListener("keydown", onKeyDown, true);
      document.addEventListener("focusin", onFocusIn);
    }
    return () => {
      cancelAnimationFrame(frame);
      if (trapped) {
        document.removeEventListener("keydown", onKeyDown, true);
        document.removeEventListener("focusin", onFocusIn);
      }
      const explicit = opts.returnFocusRef?.current ?? null;
      const target =
        explicit && explicit.isConnected ? explicit : returnTo.current;
      returnTo.current = null;
      restoreFocus(target);
    };
  }, [active, containerRef]);
}

/** Thin loading bar mounted at the top of a window (`relative overflow-hidden` host). */
export function AWindowProgress({
  label,
  className,
}: {
  label?: string;
  className?: string;
}) {
  const { t } = useUiT();
  return (
    <div
      role="progressbar"
      aria-label={t(label ?? "Chargement")}
      aria-busy="true"
      className={cn("a-window-progress", className)}
    >
      <span aria-hidden />
    </div>
  );
}

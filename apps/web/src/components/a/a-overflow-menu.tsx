"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { cn } from "@/lib/utils";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";

export type AOverflowItem = {
  id: string;
  label: ReactNode;
  onSelect?: () => void;
  disabled?: boolean;
  danger?: boolean;
};

export type AOverflowMenuProps = {
  items: AOverflowItem[];
  label?: string;
  className?: string;
  align?: "start" | "end";
};

type MenuPosition = { top: number; left: number; maxHeight: number };

/**
 * Tertiary actions — D225 `•••` overflow (opaque underlay panel).
 * The panel is portaled with fixed positioning so scrollable table wrappers
 * (`overflow-x-auto`) never clip it.
 */
export function AOverflowMenu({
  items,
  label = LAYOUT_ACTIONS.more,
  className,
  align = "end",
}: AOverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const menuId = useId();

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      close();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open, close]);

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = rootRef.current;
    const menu = menuRef.current;
    if (!anchor || !menu) return;
    const rect = anchor.getBoundingClientRect();
    const gap = 4;
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const spaceBelow = window.innerHeight - rect.bottom - gap;
    const openUp = height > spaceBelow && rect.top > spaceBelow;
    const top = openUp
      ? Math.max(gap, rect.top - gap - height)
      : rect.bottom + gap;
    const maxHeight = Math.max(
      120,
      openUp ? rect.top - gap * 2 : spaceBelow - gap,
    );
    const preferredLeft = align === "end" ? rect.right - width : rect.left;
    const left = Math.min(
      Math.max(gap, preferredLeft),
      Math.max(gap, window.innerWidth - width - gap),
    );
    setPosition({ top, left, maxHeight });
  }, [open, align, items.length]);

  if (items.length === 0) return null;

  return (
    <div ref={rootRef} className={cn("relative inline-flex", className)}>
      <AButton
        type="button"
        variant="secondary"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
        className="min-w-9 px-2"
      >
        {label === LAYOUT_ACTIONS.more ? (
          <MoreHorizontal className="size-4" aria-hidden />
        ) : (
          label
        )}
        <span className="sr-only">Plus d’actions</span>
      </AButton>
      {open
        ? createPortal(
            <ul
              ref={menuRef}
              id={menuId}
              role="menu"
              style={{
                top: position?.top ?? 0,
                left: position?.left ?? 0,
                maxHeight: position?.maxHeight,
                visibility: position ? undefined : "hidden",
              }}
              className={cn(
                "a-underlay fixed z-[var(--a-z-dropdown,60)] min-w-[11rem] overflow-y-auto py-1 shadow-lg",
              )}
            >
              {items.map((item) => (
                <li key={item.id} role="none">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    className={cn(
                      "flex w-full px-3 py-2 text-left text-[length:var(--a-text-sm)] transition-colors",
                      item.danger
                        ? "text-a-danger hover:bg-a-surface-3/70"
                        : "text-a-fg hover:bg-a-surface-3/70",
                      item.disabled && "opacity-50",
                    )}
                    onClick={() => {
                      if (item.disabled) return;
                      item.onSelect?.();
                      close();
                    }}
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>,
            document.body,
          )
        : null}
    </div>
  );
}

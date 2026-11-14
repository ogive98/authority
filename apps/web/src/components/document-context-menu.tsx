"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ADialog, AButton } from "@/components/a";
import { useUiT } from "@/lib/i18n/route-labels";
import { cn } from "@/lib/utils";

/**
 * D354 — menu contextuel documentaire réutilisable (clic droit, Maj+F10,
 * appui long tablette). Aperçu / Imprimer / Télécharger / Envoyer /
 * Sélectionner / Total sur chaque ligne de document.
 */
export type DocumentMenuAction = {
  id: string;
  label: string;
  icon?: ReactNode;
  hint?: string;
  disabled?: boolean;
  danger?: boolean;
  separatorBefore?: boolean;
  href?: string;
  onSelect?: () => void;
};

export type DocumentMenuMeta = {
  title?: string;
  subtitle?: string;
};

export type DocumentMenuState = {
  x: number;
  y: number;
  actions: DocumentMenuAction[];
  meta?: DocumentMenuMeta;
} | null;

const LONG_PRESS_MS = 480;
const MENU_WIDTH = 264;
const ITEM_HEIGHT = 34;

export function useDocumentContextMenu() {
  const [state, setState] = useState<DocumentMenuState>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchOrigin = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);

  const close = useCallback(() => setState(null), []);

  const openAt = useCallback(
    (
      x: number,
      y: number,
      actions: DocumentMenuAction[],
      meta?: DocumentMenuMeta,
    ) => {
      if (actions.length === 0) return;
      setState({ x, y, actions, meta });
    },
    [],
  );

  const openFromEvent = useCallback(
    (
      event: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void },
      actions: DocumentMenuAction[],
      meta?: DocumentMenuMeta,
    ) => {
      event.preventDefault();
      event.stopPropagation();
      openAt(event.clientX, event.clientY, actions, meta);
    },
    [openAt],
  );

  const openFromKeyboard = useCallback(
    (
      event: {
        key: string;
        shiftKey: boolean;
        currentTarget: Element;
        preventDefault: () => void;
      },
      actions: DocumentMenuAction[],
      meta?: DocumentMenuMeta,
    ) => {
      const isMenuKey =
        event.key === "ContextMenu" ||
        (event.key === "F10" && event.shiftKey);
      if (!isMenuKey) return;
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      openAt(rect.left + 24, rect.top + 24, actions, meta);
    },
    [openAt],
  );

  const longPressStart = useCallback(
    (
      event: { touches: ArrayLike<{ clientX: number; clientY: number }> },
      actions: DocumentMenuAction[],
      meta?: DocumentMenuMeta,
    ) => {
      const touch = event.touches[0];
      if (!touch) return;
      touchOrigin.current = { x: touch.clientX, y: touch.clientY };
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      longPressTimer.current = setTimeout(() => {
        const origin = touchOrigin.current;
        if (!origin) return;
        suppressClick.current = true;
        openAt(origin.x, origin.y, actions, meta);
      }, LONG_PRESS_MS);
    },
    [openAt],
  );

  const longPressMove = useCallback(
    (event: { touches: ArrayLike<{ clientX: number; clientY: number }> }) => {
      const origin = touchOrigin.current;
      const touch = event.touches[0];
      if (!origin || !touch || !longPressTimer.current) return;
      if (
        Math.abs(touch.clientX - origin.x) > 10 ||
        Math.abs(touch.clientY - origin.y) > 10
      ) {
        clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
        touchOrigin.current = null;
      }
    },
    [],
  );

  const longPressCancel = useCallback(() => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
    touchOrigin.current = null;
  }, []);

  /** À appeler en tête du onClick de ligne : avale le clic qui suit un appui long. */
  const consumeSuppressedClick = useCallback(() => {
    if (!suppressClick.current) return false;
    suppressClick.current = false;
    return true;
  }, []);

  useEffect(() => () => longPressCancel(), [longPressCancel]);

  return {
    state,
    close,
    openAt,
    openFromEvent,
    openFromKeyboard,
    longPressStart,
    longPressMove,
    longPressCancel,
    consumeSuppressedClick,
  };
}

export function DocumentContextMenu({
  state,
  onClose,
}: {
  state: DocumentMenuState;
  onClose: () => void;
}) {
  const { t } = useUiT();
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const actions = state?.actions ?? [];

  useEffect(() => {
    if (!state) return;
    const first = state.actions.findIndex((action) => !action.disabled);
    setActive(first >= 0 ? first : 0);
    const frame = window.requestAnimationFrame(() =>
      ref.current?.focus({ preventScroll: true }),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onDismiss = () => onClose();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onDismiss, true);
    window.addEventListener("resize", onDismiss);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onDismiss, true);
      window.removeEventListener("resize", onDismiss);
    };
  }, [state, onClose]);

  if (!state || typeof document === "undefined") return null;

  const enabled = actions
    .map((action, index) => (action.disabled ? -1 : index))
    .filter((index) => index >= 0);

  const run = (action: DocumentMenuAction) => {
    if (action.disabled) return;
    onClose();
    action.onSelect?.();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (enabled.length === 0) return;
      const position = enabled.indexOf(active);
      const next =
        event.key === "ArrowDown"
          ? enabled[(position + 1) % enabled.length]
          : enabled[(position - 1 + enabled.length) % enabled.length];
      setActive(next);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const action = actions[active];
      if (action) run(action);
    }
  };

  const pad = 8;
  const headerHeight = state.meta?.title ? 46 : 0;
  const separators = actions.filter((action) => action.separatorBefore).length;
  const approxHeight =
    10 + headerHeight + actions.length * ITEM_HEIGHT + separators * 9 + 26;
  const left = Math.min(
    Math.max(pad, state.x),
    Math.max(pad, window.innerWidth - MENU_WIDTH - pad),
  );
  const top = Math.min(
    Math.max(pad, state.y),
    Math.max(pad, window.innerHeight - approxHeight - pad),
  );

  return createPortal(
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      aria-label={state.meta?.title ?? t("Actions du document")}
      className="fixed z-[var(--a-z-dropdown)] min-w-[16.5rem] max-w-[19rem] bg-a-surface-2 py-1 focus:outline-none"
      style={{
        left,
        top,
        boxShadow: "var(--a-shadow-card)",
        border: "1px solid var(--a-border-subtle)",
        borderRadius: "var(--a-radius-md)",
      }}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {state.meta?.title ? (
        <p className="truncate px-3 pt-1 pb-1.5 text-[length:var(--a-text-xs)] text-a-fg-subtle">
          <span className="font-medium text-a-fg">{state.meta.title}</span>
          {state.meta.subtitle ? ` · ${state.meta.subtitle}` : ""}
        </p>
      ) : null}
      <ul>
        {actions.map((action, index) => {
          const content = (
            <>
              {action.icon ? (
                <span className="shrink-0 text-a-fg-muted [&_svg]:size-4">
                  {action.icon}
                </span>
              ) : null}
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{action.label}</span>
                {action.hint ? (
                  <span className="truncate text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    {action.hint}
                  </span>
                ) : null}
              </span>
            </>
          );
          const itemClass = cn(
            "flex w-full items-center gap-2 px-3 py-1.5 text-left text-[length:var(--a-text-sm)] transition-colors",
            action.danger
              ? "text-a-danger hover:bg-a-surface-3/70"
              : "text-a-fg hover:bg-a-surface-3/70",
            action.disabled && "cursor-not-allowed opacity-45",
            index === active && !action.disabled && "bg-a-surface-3/70",
          );
          return (
            <Fragment key={action.id}>
              {action.separatorBefore ? (
                <li
                  role="separator"
                  className="my-1 h-px bg-a-border-subtle"
                />
              ) : null}
              <li role="none">
                {action.href ? (
                  <a
                    role="menuitem"
                    href={action.href}
                    className={itemClass}
                    onClick={onClose}
                  >
                    {content}
                  </a>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={action.disabled}
                    aria-disabled={action.disabled}
                    tabIndex={-1}
                    className={itemClass}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => run(action)}
                  >
                    {content}
                  </button>
                )}
              </li>
            </Fragment>
          );
        })}
      </ul>
      <p className="px-3 pt-1.5 pb-0.5 text-[length:var(--a-text-xs)] text-a-fg-subtle">
        {t("Clic droit · Maj+F10 · appui long")}
      </p>
    </div>,
    document.body,
  );
}

export type DocumentTotalsRow = {
  label: string;
  value: string;
  emphasis?: boolean;
};

export type DocumentTotalsSection = {
  label: string;
  rows: DocumentTotalsRow[];
};

export type DocumentTotals = {
  title: string;
  subtitle?: string;
  sections: DocumentTotalsSection[];
  note?: string;
};

export function DocumentTotalsDialog({
  totals,
  onClose,
}: {
  totals: DocumentTotals | null;
  onClose: () => void;
}) {
  const { t } = useUiT();
  return (
    <ADialog
      open={totals !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={totals?.title ?? t("Total")}
      description={totals?.subtitle}
      size="sm"
      footer={
        <AButton type="button" variant="secondary" size="sm" onClick={onClose}>
          {t("Fermer")}
        </AButton>
      }
    >
      <div className="space-y-4">
        {(totals?.sections ?? []).map((section) => (
          <section key={section.label}>
            <p className="text-[length:var(--a-text-xs)] uppercase tracking-wide text-a-fg-subtle">
              {section.label}
            </p>
            <dl className="mt-1 divide-y divide-a-border-subtle">
              {section.rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-3 py-1.5"
                >
                  <dt
                    className={cn(
                      "text-[length:var(--a-text-sm)]",
                      row.emphasis
                        ? "font-medium text-a-fg"
                        : "text-a-fg-muted",
                    )}
                  >
                    {row.label}
                  </dt>
                  <dd
                    className={cn(
                      "a-mono a-tabular text-[length:var(--a-text-sm)] text-a-fg",
                      row.emphasis && "font-medium",
                    )}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        {totals?.note ? (
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            {totals.note}
          </p>
        ) : null}
      </div>
    </ADialog>
  );
}

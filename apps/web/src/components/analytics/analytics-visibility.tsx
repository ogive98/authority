"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { APageSection } from "@/components/a";
import type { APageSectionProps } from "@/components/a/a-page-section";
import { AOverflowMenu, type AOverflowItem } from "@/components/a";

type WidgetEntry = { id: string; label: string };

type VisibilityApi = {
  hidden: Set<string>;
  widgets: WidgetEntry[];
  register: (id: string, label: string) => () => void;
  toggle: (id: string) => void;
  showAll: () => void;
};

const VisibilityContext = createContext<VisibilityApi | null>(null);

const STORAGE_PREFIX = "authority.analytics.hidden.v1";

function readHidden(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((value): value is string => typeof value === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

/** Hides analytics widgets per tab; list persisted locally (D294 — no server round-trip). */
export function AnalyticsVisibilityProvider({
  scope,
  children,
}: {
  scope: string;
  children: ReactNode;
}) {
  const storageKey = `${STORAGE_PREFIX}.${scope}`;
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [widgets, setWidgets] = useState<WidgetEntry[]>([]);

  useEffect(() => {
    setHidden(readHidden(storageKey));
  }, [storageKey]);

  const persist = useCallback(
    (next: Set<string>) => {
      setHidden(next);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify([...next]));
      } catch {
        /* storage plein — le masquage reste valable pour la session */
      }
    },
    [storageKey],
  );

  const register = useCallback((id: string, label: string) => {
    setWidgets((prev) =>
      prev.some((entry) => entry.id === id) ? prev : [...prev, { id, label }],
    );
    return () => {
      setWidgets((prev) => prev.filter((entry) => entry.id !== id));
    };
  }, []);

  const toggle = useCallback(
    (id: string) => {
      const next = new Set(hidden);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      persist(next);
    },
    [hidden, persist],
  );

  const showAll = useCallback(() => persist(new Set()), [persist]);

  const api = useMemo<VisibilityApi>(
    () => ({ hidden, widgets, register, toggle, showAll }),
    [hidden, widgets, register, toggle, showAll],
  );

  return (
    <VisibilityContext.Provider value={api}>
      {children}
    </VisibilityContext.Provider>
  );
}

export function useAnalyticsWidget(id: string | null, label: string | null) {
  const api = useContext(VisibilityContext);
  const register = api?.register;
  useEffect(() => {
    if (!register || !id || !label) return undefined;
    return register(id, label);
  }, [register, id, label]);
  return { hidden: Boolean(api && id && api.hidden.has(id)) };
}

export function widgetId(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** APageSection que le menu « Widgets » peut masquer (sans provider : inchangé). */
export function AnalyticsSection(props: APageSectionProps) {
  const id = props.title ? widgetId(props.title) : null;
  const { hidden } = useAnalyticsWidget(id, props.title ?? null);
  if (hidden) return null;
  return <APageSection {...props} />;
}

/** Menu « Widgets » — coche/décoche chaque section de la page. */
export function AnalyticsWidgetsMenu() {
  const api = useContext(VisibilityContext);
  if (!api || api.widgets.length === 0) return null;
  const items: AOverflowItem[] = [
    {
      id: "show-all",
      label: "Tout afficher",
      disabled: api.hidden.size === 0,
      onSelect: api.showAll,
    },
    ...api.widgets.map((entry) => ({
      id: entry.id,
      label: `${api.hidden.has(entry.id) ? "◻" : "◼"} ${entry.label}`,
      onSelect: () => api.toggle(entry.id),
    })),
  ];
  return <AOverflowMenu label="Widgets" items={items} />;
}

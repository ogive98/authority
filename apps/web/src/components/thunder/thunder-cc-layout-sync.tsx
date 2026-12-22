"use client";

import { useEffect, useRef, useState } from "react";
import {
  fetchThunderCcLayout,
  saveThunderCcLayout,
  type ThunderCcLayoutDto,
} from "@/lib/thunder/cc-layout-api";
import type { ThunderAlertThresholds } from "@/lib/thunder/alert-thresholds";
import { useThunderDashboardStore } from "@/stores/thunder-dashboard-store";
import { useHydratedLocale } from "@/stores/locale-store";
import { AButton } from "@/components/a";

const SAVE_DEBOUNCE_MS = 2_500;

type SyncHint =
  | { kind: "cloud"; time?: string }
  | { kind: "local" }
  | { kind: "saved"; time?: string }
  | { kind: "error"; detail?: string };

/**
 * Hydrate Thunder CC layout from server (USER set_value), keep localStorage
 * as offline cache, debounce cloud save after local edits.
 */
export function ThunderCcLayoutSync({
  className,
}: {
  className?: string;
}) {
  const it = useHydratedLocale() === "it";
  const widgets = useThunderDashboardStore((s) => s.widgets);
  const compact = useThunderDashboardStore((s) => s.compact);
  const thresholds = useThunderDashboardStore((s) => s.thresholds);
  const applyServerLayout = useThunderDashboardStore((s) => s.applyServerLayout);
  const [status, setStatus] = useState<"idle" | "loading" | "saving" | "ok" | "err">(
    "loading",
  );
  const [hint, setHint] = useState<SyncHint | null>(null);
  const hydrated = useRef(false);
  const skipNextSave = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setStatus("loading");
      const remote = await fetchThunderCcLayout();
      if (cancelled) return;
      if (remote?.widgets?.length) {
        applyServerLayout({
          widgets: remote.widgets.map((w) => ({
            id: w.id,
            widgetDefinitionId: w.widgetDefinitionId,
            dashboardId: "thunder.command-center",
            position: w.position,
            configuration: {},
            visibility: w.visibility,
            order: w.order,
          })),
          compact: remote.compact,
          thresholds: remote.thresholds as Partial<ThunderAlertThresholds> | undefined,
        });
        setHint({
          kind: "cloud",
          time: remote.updatedAt ? remote.updatedAt.slice(11, 19) : undefined,
        });
        skipNextSave.current = true;
      } else {
        setHint({ kind: "local" });
      }
      hydrated.current = true;
      setStatus("idle");
    })();
    return () => {
      cancelled = true;
    };
  }, [applyServerLayout]);

  useEffect(() => {
    if (!hydrated.current) return;
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void pushSave();
    }, SAVE_DEBOUNCE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional snapshot deps
  }, [widgets, compact, thresholds]);

  async function pushSave() {
    const payload: ThunderCcLayoutDto = {
      v: 1,
      widgets: widgets.map((w) => ({
        id: w.id,
        widgetDefinitionId: w.widgetDefinitionId,
        position: w.position,
        visibility: w.visibility,
        order: w.order,
      })),
      compact,
      thresholds: { ...thresholds },
    };
    setStatus("saving");
    const res = await saveThunderCcLayout(payload);
    if (res.ok) {
      setStatus("ok");
      setHint({
        kind: "saved",
        time: res.layout?.updatedAt
          ? res.layout.updatedAt.slice(11, 19)
          : undefined,
      });
      window.setTimeout(() => setStatus("idle"), 2_000);
    } else {
      setStatus("err");
      setHint({ kind: "error", detail: res.error?.slice(0, 48) });
    }
  }

  let hintText: string | null = null;
  if (hint?.kind === "cloud") {
    hintText = hint.time ? `cloud ${hint.time}` : "cloud";
  } else if (hint?.kind === "local") {
    hintText = it ? "locale" : "local";
  } else if (hint?.kind === "saved") {
    const word = it ? "salvato" : "sauvé";
    hintText = hint.time ? `${word} ${hint.time}` : word;
  } else if (hint?.kind === "error") {
    hintText = hint.detail || (it ? "errore" : "erreur");
  }

  return (
    <div className={className}>
      <AButton
        type="button"
        size="sm"
        variant="secondary"
        disabled={status === "loading" || status === "saving"}
        onClick={() => void pushSave()}
        title={
          it
            ? "Persisti il layout Thunder (USER / server)"
            : "Persister le layout Thunder (USER / serveur)"
        }
      >
        {status === "saving"
          ? "…"
          : status === "loading"
            ? it
              ? "Sincro…"
              : "Sync…"
            : "Cloud"}
      </AButton>
      {hintText ? (
        <span
          className={
            status === "err"
              ? "text-[length:var(--a-text-xs)] text-a-danger-fg"
              : "text-[length:var(--a-text-xs)] text-a-fg-subtle"
          }
        >
          {hintText}
        </span>
      ) : null}
    </div>
  );
}

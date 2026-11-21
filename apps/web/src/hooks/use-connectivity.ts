"use client";

import { useEffect, useState } from "react";

export type ApiProbe = {
  ok: boolean | null;
  latencyMs: number | null;
  checkedAt: number | null;
};

const PROBE_MS = 30_000;
const PROBE_TIMEOUT_MS = 5_000;

/** Browser network state + periodic API liveness probe (Lot D). */
export function useConnectivity(): { online: boolean; api: ApiProbe } {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [api, setApi] = useState<ApiProbe>({
    ok: null,
    latencyMs: null,
    checkedAt: null,
  });

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    let cancelled = false;
    const probe = async () => {
      if (document.hidden || !navigator.onLine) return;
      const started = performance.now();
      try {
        const res = await fetch("/health/live", {
          cache: "no-store",
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        });
        if (cancelled) return;
        setApi({
          ok: res.ok,
          latencyMs: Math.round(performance.now() - started),
          checkedAt: Date.now(),
        });
      } catch {
        if (cancelled) return;
        setApi({ ok: false, latencyMs: null, checkedAt: Date.now() });
      }
    };

    void probe();
    const timer = window.setInterval(() => {
      void probe();
    }, PROBE_MS);
    const onVisible = () => {
      if (!document.hidden) void probe();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return { online, api };
}

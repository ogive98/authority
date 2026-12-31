"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { fetchPendingCount, PRINT_DEMAND_EVENT } from "@/lib/print";
import { useLicenseModuleKeys } from "@/hooks/use-license-modules";
import { licenseAllowsModule } from "@/lib/license-modules";

/**
 * Header entry point for the Print Engine — remaining labels badge, 30 s refresh.
 * Visibility is decided by the endpoint itself (403 = no print access), so a
 * transient grants fetch can never hide a badge the server would allow.
 * A settled license edition without `print` skips the endpoint altogether.
 */
export function PrintBell() {
  const [pending, setPending] = useState<number | null>(null);
  const [denied, setDenied] = useState(false);
  const { moduleKeys, settled } = useLicenseModuleKeys();
  const licenseDenied = licenseAllowsModule(moduleKeys, "print") === false;

  useEffect(() => {
    if (denied || licenseDenied || !settled) return;
    let alive = true;
    async function tick(force = false) {
      // Background tabs only refresh when they become visible again.
      if (!force && document.hidden) return;
      const res = await fetchPendingCount();
      if (!alive) return;
      if (res.ok) setPending(res.data.labels);
      else if (res.status === 403) setDenied(true);
    }
    void tick(true);
    const id = window.setInterval(() => void tick(), 30_000);
    const onVisible = () => {
      if (!document.hidden) void tick(true);
    };
    const onDemandChanged = () => void tick(true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(PRINT_DEMAND_EVENT, onDemandChanged);
    return () => {
      alive = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(PRINT_DEMAND_EVENT, onDemandChanged);
    };
  }, [denied, licenseDenied, settled]);

  if (denied || licenseDenied || !settled) return null;

  const label =
    pending && pending > 0
      ? `Impression — ${pending} ${pending > 1 ? "étiquettes restantes" : "étiquette restante"}`
      : "Impression";

  return (
    <Link
      href="/labels?tab=print"
      title={label}
      aria-label={label}
      className="a-action-quiet relative inline-flex h-8 w-8 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted"
    >
      <Printer className="h-4 w-4" strokeWidth={1.5} aria-hidden />
      {pending && pending > 0 ? (
        <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-a-danger px-1 text-[9px] font-medium text-white">
          {pending > 9 ? "9+" : pending}
        </span>
      ) : null}
    </Link>
  );
}

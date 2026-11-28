"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  fetchLicenseBootstrapState,
  licenseDaysLeft,
  type LicenseBootstrapState,
} from "@/lib/license-bootstrap";

type Tone = "success" | "warning" | "danger";

const TONE_CLASSES: Record<Tone, string> = {
  success: "border-a-success/40 bg-a-success-soft text-a-success-fg",
  warning: "border-a-warning/40 bg-a-warning-soft text-a-warning-fg",
  danger: "border-a-danger/40 bg-a-danger-soft text-a-danger-fg",
};

export function LicenseBanner() {
  const [state, setState] = useState<LicenseBootstrapState | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const next = await fetchLicenseBootstrapState();
      if (!cancelled) setState(next);
    }
    void load();
    const timer = window.setInterval(() => void load(), 10 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  if (!state) return null;

  const daysLeft = licenseDaysLeft(state);
  const locked =
    state.required ||
    state.clockAnomaly ||
    state.status === "expired" ||
    state.status === "invalid" ||
    (daysLeft !== null && daysLeft <= 0);

  let tone: Tone = "success";
  if (locked || (daysLeft !== null && daysLeft <= 3)) tone = "danger";
  else if (daysLeft !== null && daysLeft <= 7) tone = "warning";

  const label = locked
    ? state.clockAnomaly
      ? "Horloge système antérieure — écritures bloquées"
      : state.required
        ? "Aucune licence active — écritures bloquées"
        : "Licence expirée — écritures bloquées"
    : `${state.source === "DEMO" ? "Démo" : state.editionLabel ?? state.plan} · J-${daysLeft ?? "?"}`;

  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-1.5 text-[10px] leading-relaxed ${TONE_CLASSES[tone]}`}
      role={locked ? "alert" : "status"}
    >
      <span className="font-medium uppercase tracking-[0.14em]">{label}</span>
      <span className="opacity-80">
        {locked
          ? "Consultation et exports restent disponibles."
          : "Consultation et exports restent disponibles."}
      </span>
      <Link
        href="/setup/license"
        className="ml-auto whitespace-nowrap font-medium underline underline-offset-2 hover:no-underline"
      >
        {locked ? "Saisir une clé" : "Gérer la licence"}
      </Link>
    </div>
  );
}
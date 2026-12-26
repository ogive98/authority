"use client";

import { useEffect, useState } from "react";

type Probe = "pending" | "loaded" | "missing";

/** Confirme que la police auto-hébergée Space Grotesk est réellement chargée. */
export function FontProbe() {
  const [state, setState] = useState<Probe>("pending");

  useEffect(() => {
    let alive = true;
    document.fonts
      .load('13px "Space Grotesk"')
      .then(() => {
        if (!alive) return;
        setState(document.fonts.check('13px "Space Grotesk"') ? "loaded" : "missing");
      })
      .catch(() => {
        if (alive) setState("missing");
      });
    return () => {
      alive = false;
    };
  }, []);

  const label =
    state === "loaded"
      ? "Space Grotesk chargée"
      : state === "missing"
        ? "Space Grotesk absente"
        : "Vérification de Space Grotesk…";

  return (
    <span
      data-font-probe={state}
      style={{
        fontSize: "var(--fs-meta)",
        color:
          state === "missing"
            ? "var(--danger-fg)"
            : state === "loaded"
              ? "var(--success-fg)"
              : "var(--text-secondary)",
      }}
    >
      {label}
    </span>
  );
}

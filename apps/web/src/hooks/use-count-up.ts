"use client";

import { useEffect, useRef, useState } from "react";

const DEFAULT_DURATION_MS = 900;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Anime une valeur numérique de sa valeur courante (0 au premier rendu)
 * jusqu'à la cible à l'ouverture, en respectant `prefers-reduced-motion`.
 */
export function useCountUp(target: number, durationMs = DEFAULT_DURATION_MS): number {
  const [value, setValue] = useState(0);
  const currentRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const safeTarget = Number.isFinite(target) ? target : 0;
    const from = currentRef.current;
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || from === safeTarget) {
      currentRef.current = safeTarget;
      setValue(safeTarget);
      return;
    }
    let start: number | null = null;
    const step = (now: number) => {
      if (start == null) start = now;
      const t = Math.min(1, (now - start) / durationMs);
      const next = t >= 1 ? safeTarget : from + (safeTarget - from) * easeOutCubic(t);
      currentRef.current = next;
      setValue(next);
      rafRef.current = t >= 1 ? null : requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [target, durationMs]);

  return value;
}

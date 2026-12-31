"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import Image from "next/image";

const STORAGE_KEY = "authority.entry";
const LAUNCH_MS = 1000;
const REVEAL_MS = 1000;

/* Layout effect côté client pour afficher le champ blanc avant le premier
   paint du shell : sinon une image du dashboard apparaît avant la révélation. */
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Ask the shell to reveal the dashboard through a whitefield on next mount. */
export function requestEntryReveal() {
  try {
    sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    /* storage blocked — skip the reveal, never block login */
  }
}

/* Survives React StrictMode's double effect run so the reveal is not consumed
   twice in dev; cleared once the animation ends. */
let pendingReveal: number | null = null;

function takePendingReveal(): number | null {
  if (pendingReveal !== null) return pendingReveal;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    const startedAt = raw ? Number(raw) : NaN;
    pendingReveal = Number.isFinite(startedAt) ? startedAt : null;
  } catch {
    pendingReveal = null;
  }
  return pendingReveal;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** 14 luminous particles drifting out of the mark. */
const DOTS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.17;
  const distance = 90 + ((i * 37) % 120);
  return {
    dx: `${Math.round(Math.cos(angle) * distance)}px`,
    dy: `${Math.round(Math.sin(angle) * distance)}px`,
    delay: `${80 + (i % 7) * 36}ms`,
    size: `${2 + (i % 3)}px`,
  };
});

function Stage({ phase }: { phase: "launch" | "reveal" }) {
  return (
    <>
      <div className={`a-entry__glow a-entry__glow--${phase}`} aria-hidden />
      <div className="a-entry__dots" aria-hidden>
        {DOTS.map((dot, i) => (
          <span
            key={i}
            className={`a-entry__dot a-entry__dot--${phase}`}
            style={
              {
                "--dx": dot.dx,
                "--dy": dot.dy,
                "--dot-delay": dot.delay,
                "--dot-size": dot.size,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <div className="a-entry__stage" aria-hidden>
        <Image
          src="/brand/authority-wordmark.svg"
          alt=""
          width={695}
          height={82}
          unoptimized
          priority
          className={`a-entry__mark a-entry__mark--${phase}`}
        />
        <p className={`a-entry__caption a-entry__caption--${phase}`}>
          ERP industriel modulaire
        </p>
      </div>
    </>
  );
}

/** Full-screen white launch played on the business login page. */
export function EntryLaunch() {
  return (
    <div className="a-entry a-entry--launch" aria-hidden>
      <Stage phase="launch" />
    </div>
  );
}

/** Fades the whitefield out on the first dashboard render after login. */
export function EntryReveal() {
  const [mode, setMode] = useState<"idle" | "launch" | "reveal">("idle");
  const [joinOffset, setJoinOffset] = useState(0);

  useIsomorphicLayoutEffect(() => {
    const startedAt = takePendingReveal();
    if (startedAt === null || prefersReducedMotion()) {
      pendingReveal = null;
      return;
    }
    // Le shell peut monter avant la fin de l'écran blanc : on reprend
    // l'animation de lancement là où elle en est, sans à-coup.
    const elapsed = Math.max(0, Date.now() - startedAt);
    const timers: number[] = [];
    const endAfter = (delay: number) => {
      timers.push(
        window.setTimeout(() => {
          pendingReveal = null;
          setMode("idle");
        }, delay),
      );
    };
    if (elapsed < LAUNCH_MS) {
      setJoinOffset(elapsed);
      setMode("launch");
      timers.push(
        window.setTimeout(() => {
          setMode("reveal");
          endAfter(REVEAL_MS);
        }, LAUNCH_MS - elapsed),
      );
    } else {
      setMode("reveal");
      endAfter(REVEAL_MS);
    }
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, []);

  if (mode === "idle") return null;
  if (mode === "launch") {
    return (
      <div
        className="a-entry a-entry--launch a-entry--handoff"
        style={{ "--a-entry-join": `-${joinOffset}ms` } as React.CSSProperties}
        aria-hidden
      >
        <Stage phase="launch" />
      </div>
    );
  }
  return (
    <div className="a-entry a-entry--reveal" aria-hidden>
      <div className="a-entry__grid" />
      <Stage phase="reveal" />
    </div>
  );
}

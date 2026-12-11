"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

const STORAGE_KEY = "authority.entry";

/** Ask the shell to reveal the dashboard through a whitefield on next mount. */
export function requestEntryReveal() {
  try {
    sessionStorage.setItem(STORAGE_KEY, "1");
  } catch {
    /* storage blocked — skip the reveal, never block login */
  }
}

/* Survives React StrictMode's double effect run so the reveal is not consumed
   twice in dev; cleared once the animation ends. */
let pendingReveal: boolean | null = null;

function takePendingReveal(): boolean {
  if (pendingReveal !== null) return pendingReveal;
  try {
    pendingReveal = sessionStorage.getItem(STORAGE_KEY) === "1";
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    pendingReveal = false;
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
    delay: `${180 + (i % 7) * 70}ms`,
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
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!takePendingReveal() || prefersReducedMotion()) {
      pendingReveal = null;
      return;
    }
    setPlaying(true);
    const timer = window.setTimeout(() => {
      pendingReveal = null;
      setPlaying(false);
    }, 1300);
    return () => window.clearTimeout(timer);
  }, []);

  if (!playing) return null;
  return (
    <div className="a-entry a-entry--reveal" aria-hidden>
      <Stage phase="reveal" />
    </div>
  );
}

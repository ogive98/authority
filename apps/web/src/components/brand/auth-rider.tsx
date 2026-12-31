"use client";

/**
 * From Uiverse.io by anand_4957 - https://uiverse.io/anand_4957/moody-ladybug-99
 * MIT License, Copyright (c) anand_4957 (Anand Kotadiya)
 */
import { useEffect, useRef, type AnimationEvent } from "react";

const EXIT_FALLBACK_MS = 1900;

type AuthRiderProps = {
  flying: boolean;
  onLaunch: () => void;
  onExited: () => void;
  label: string;
};

export function AuthRider({ flying, onLaunch, onExited, label }: AuthRiderProps) {
  const exitedRef = useRef(false);

  useEffect(() => {
    if (!flying) return;
    const timer = window.setTimeout(() => {
      if (exitedRef.current) return;
      exitedRef.current = true;
      onExited();
    }, EXIT_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [flying, onExited]);

  function handleAnimationEnd(event: AnimationEvent<HTMLDivElement>) {
    if (!flying || event.animationName !== "a-auth-rider-exit") return;
    if (exitedRef.current) return;
    exitedRef.current = true;
    onExited();
  }

  return (
    <div className={flying ? "a-auth-rider is-flying" : "a-auth-rider"}>
      <div className="a-auth-rider__stage">
        <button
          type="button"
          className="a-auth-rider__trigger"
          onClick={onLaunch}
          disabled={flying}
          aria-label={label}
        >
          <span className="a-auth-rider__ride" onAnimationEnd={handleAnimationEnd}>
            <span className="a-auth-rider__loader">
              <span className="a-auth-rider__body">
                <span />
                <span />
                <span />
                <span />
              </span>
              <span className="a-auth-rider__base">
                <span />
                <span className="a-auth-rider__face" />
              </span>
            </span>
          </span>
        </button>
      </div>
      <div className="a-auth-rider__longfazers" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

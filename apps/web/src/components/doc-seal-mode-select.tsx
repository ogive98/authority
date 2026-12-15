"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, ShieldCheck } from "lucide-react";
import { softSelect } from "@/lib/d294-ui";
import {
  getDocSealGenerationMode,
  setDocSealGenerationMode,
  subscribeDocSealGenerationMode,
  type DocSealGenerationMode,
} from "@/lib/doc-seal-mode";
import { cn } from "@/lib/utils";

const MODE_OPTIONS: Array<{
  value: DocSealGenerationMode;
  label: string;
  hint: string;
}> = [
  {
    value: "DEFAULT",
    label: "Sceau par défaut",
    hint: "Visibilité réglée dans Documents › Sceaux",
  },
  {
    value: "PUBLIC",
    label: "Sceau public",
    hint: "QR vérifiable sans compte",
  },
  {
    value: "AUTHENTICATED",
    label: "Sceau authentifié",
    hint: "QR : vérification après connexion ERP",
  },
];

const modeLabel = (mode: DocSealGenerationMode) =>
  MODE_OPTIONS.find((option) => option.value === mode)?.label ??
  "Sceau par défaut";

/** Choix Public / Authentifié appliqué aux PDF générés (QR + /verify). */
export function DocSealModeSelect({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const mode = useSyncExternalStore(
    subscribeDocSealGenerationMode,
    getDocSealGenerationMode,
    () => "DEFAULT" as DocSealGenerationMode,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  if (compact) {
    const label = modeLabel(mode);
    return (
      <div ref={rootRef} className={cn("relative", className)}>
        <button
          type="button"
          className={cn(
            "relative inline-flex h-7 w-7 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted transition-colors hover:bg-a-surface-3 hover:text-a-fg",
            mode !== "DEFAULT" && "text-a-accent",
          )}
          title={`${label} — choisir la visibilité du sceau`}
          aria-label={`${label}. Choisir la visibilité du sceau des PDF générés.`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden />
          {mode !== "DEFAULT" ? (
            <span
              className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-a-accent"
              aria-hidden
            />
          ) : null}
        </button>
        {menuOpen ? (
          <div
            role="menu"
            aria-label="Visibilité du sceau des PDF"
            className="absolute top-full right-0 z-50 mt-1 w-64 rounded-[var(--a-radius-md)] border border-[color:var(--a-border-subtle)] bg-a-surface-2 p-1 shadow-lg"
          >
            {MODE_OPTIONS.map((option) => {
              const active = mode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  className={cn(
                    "flex w-full items-start justify-between gap-2 rounded-[var(--a-radius-sm)] px-2.5 py-2 text-left transition-colors hover:bg-a-surface-3",
                    active ? "text-a-fg" : "text-a-fg-muted",
                  )}
                  onClick={() => {
                    setDocSealGenerationMode(option.value);
                    setMenuOpen(false);
                  }}
                >
                  <span className="min-w-0">
                    <span className="block text-[length:var(--a-text-xs)] font-medium">
                      {option.label}
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-snug text-a-fg-subtle">
                      {option.hint}
                    </span>
                  </span>
                  {active ? (
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-a-accent"
                      strokeWidth={1.8}
                      aria-hidden
                    />
                  ) : null}
                </button>
              );
            })}
            <div className="mt-1 border-t border-[color:var(--a-border-subtle)] pt-1">
              <Link
                href="/documents#sceaux"
                className="block rounded-[var(--a-radius-sm)] px-2.5 py-1.5 text-[length:var(--a-text-xs)] text-a-accent hover:bg-a-surface-3"
                onClick={() => setMenuOpen(false)}
              >
                Sceaux documentaires
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle">
        Prochains PDF générés
      </span>
      <select
        aria-label="Visibilité du sceau des PDF générés"
        title="Sceau des prochains PDF : défaut société, public ou authentifié"
        value={mode}
        onChange={(e) =>
          setDocSealGenerationMode(e.target.value as DocSealGenerationMode)
        }
        className={softSelect}
      >
        <option value="DEFAULT">Sceau : défaut</option>
        <option value="PUBLIC">Sceau : public</option>
        <option value="AUTHENTICATED">Sceau : authentifié</option>
      </select>
      <span className="mt-1 block text-[10px] leading-relaxed text-a-fg-subtle">
        Public = QR vérifiable sans compte · Authentifié = QR exige une
        connexion ERP.
      </span>
    </label>
  );
}

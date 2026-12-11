"use client";

import { useSyncExternalStore } from "react";
import { ShieldCheck } from "lucide-react";
import { softSelect } from "@/lib/d294-ui";
import {
  getDocSealGenerationMode,
  setDocSealGenerationMode,
  subscribeDocSealGenerationMode,
  type DocSealGenerationMode,
} from "@/lib/doc-seal-mode";
import { cn } from "@/lib/utils";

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

  const select = (
    <select
      aria-label="Visibilité du sceau des PDF générés"
      title="Sceau des prochains PDF : défaut société, public ou authentifié"
      value={mode}
      onChange={(e) =>
        setDocSealGenerationMode(e.target.value as DocSealGenerationMode)
      }
      className={
        compact
          ? "max-w-[9.5rem] truncate bg-transparent text-[10px] text-a-fg-muted outline-none"
          : softSelect
      }
    >
      <option value="DEFAULT">Sceau : défaut</option>
      <option value="PUBLIC">Sceau : public</option>
      <option value="AUTHENTICATED">Sceau : authentifié</option>
    </select>
  );

  if (compact) {
    const order: DocSealGenerationMode[] = [
      "DEFAULT",
      "PUBLIC",
      "AUTHENTICATED",
    ];
    const next = order[(order.indexOf(mode) + 1) % order.length]!;
    const label =
      mode === "PUBLIC"
        ? "Sceau public"
        : mode === "AUTHENTICATED"
          ? "Sceau authentifié"
          : "Sceau par défaut";
    return (
      <button
        type="button"
        className={cn(
          "inline-flex h-7 w-7 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted transition-colors hover:text-a-fg",
          mode !== "DEFAULT" && "text-a-accent",
          className,
        )}
        title={`${label} — cliquer pour changer`}
        aria-label={`${label}. Changer la visibilité du sceau des PDF générés.`}
        onClick={() => setDocSealGenerationMode(next)}
      >
        <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden />
      </button>
    );
  }

  return (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle">
        Prochains PDF générés
      </span>
      {select}
      <span className="mt-1 block text-[10px] leading-relaxed text-a-fg-subtle">
        Public = QR vérifiable sans compte · Authentifié = QR exige une
        connexion ERP.
      </span>
    </label>
  );
}

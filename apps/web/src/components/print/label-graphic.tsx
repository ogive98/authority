"use client";

import { useEffect, useRef, useState } from "react";
import { AButton } from "@/components/a";
import * as print from "@/lib/print";

/**
 * Preprinted label artwork: positioning guide for the visual editor, never
 * printed. Shared by the product fiche and the Impression models section.
 */
export function LabelGraphic({
  templateId,
  code,
  hasBackground,
  updatedAt,
  onChange,
  compact = false,
}: {
  templateId: string;
  code?: string;
  hasBackground?: boolean;
  updatedAt?: string;
  onChange?: () => void;
  compact?: boolean;
}) {
  const [stored, setStored] = useState(Boolean(hasBackground));
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<"upload" | "clear" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setStored(Boolean(hasBackground));
  }, [hasBackground, templateId]);

  async function onUpload(file: File | null) {
    if (!file) return;
    setBusy("upload");
    setError(null);
    setNotice(null);
    const res = await print.uploadTemplateBackground(templateId, file);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setStored(true);
    setVersion((value) => value + 1);
    setNotice("Graphique préimprimé enregistré — il ne sera pas imprimé.");
    onChange?.();
  }

  async function onClear() {
    setBusy("clear");
    setError(null);
    setNotice(null);
    const res = await print.deleteTemplateBackground(templateId);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setStored(false);
    setNotice("Graphique préimprimé retiré.");
    onChange?.();
  }

  return (
    <div className="space-y-2">
      <p className="text-[length:var(--a-text-sm)] font-medium">
        Graphique préimprimé
      </p>
      <p className="text-[11px] text-a-fg-subtle">
        PNG, JPEG ou WebP (8 Mo max). Repère visuel uniquement — jamais imprimé.
      </p>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(event) => {
          void onUpload(event.target.files?.[0] ?? null);
          event.target.value = "";
        }}
      />
      {stored ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={print.templateBackgroundUrl(
            templateId,
            `${updatedAt ?? ""}-${version}`,
          )}
          alt={`Graphique préimprimé ${code ?? ""}`.trim()}
          className={`${
            compact ? "max-h-32" : "max-h-44"
          } w-auto max-w-full rounded-[var(--a-radius-sm)] border border-a-stroke bg-white object-contain`}
        />
      ) : (
        <div className="flex h-24 max-w-xs items-center justify-center rounded-[var(--a-radius-sm)] border border-dashed border-a-stroke text-[length:var(--a-text-xs)] text-a-fg-subtle">
          Aucun graphique préimprimé
        </div>
      )}
      {error ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-xs)] text-a-danger-fg">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-success-soft px-3 py-2 text-[length:var(--a-text-xs)] text-a-success-fg">
          {notice}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <AButton
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy !== null}
          onClick={() => fileRef.current?.click()}
        >
          {busy === "upload"
            ? "Chargement…"
            : stored
              ? "Remplacer le graphique"
              : "Charger le graphique"}
        </AButton>
        {stored ? (
          <AButton
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => void onClear()}
          >
            {busy === "clear" ? "Retrait…" : "Retirer"}
          </AButton>
        ) : null}
      </div>
    </div>
  );
}

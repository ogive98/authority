"use client";

import { useEffect, useState } from "react";
import { AButton, AErrorState, ASkeleton } from "@/components/a";
import { fetchEffectiveSettings, putCompanySetting } from "@/lib/settings";

const FIELDS = [
  {
    key: "finance.invoice.print.terms",
    label: "Conditions générales de vente (CGV)",
    maxLength: 4000,
    rows: 8,
  },
  {
    key: "finance.invoice.print.health_notice",
    label: "Mention sanitaire",
    maxLength: 500,
    rows: 3,
  },
  {
    key: "finance.invoice.print.claims_notice",
    label: "Mention réclamations",
    maxLength: 500,
    rows: 3,
  },
  {
    key: "finance.invoice.print.tax_notice",
    label: "Mention taxes",
    maxLength: 500,
    rows: 3,
  },
] as const;

type PrintDraft = Record<(typeof FIELDS)[number]["key"], string>;

export function PrefsInvoicePrintPanel({
  canCompanyWrite,
}: {
  canCompanyWrite: boolean;
}) {
  const [draft, setDraft] = useState<PrintDraft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!canCompanyWrite) return;
    let cancelled = false;
    setDraft(null);
    setLoadError(null);
    setSaveError(null);
    setSaved(false);
    void (async () => {
      const res = await fetchEffectiveSettings();
      if (cancelled) return;
      if (!res.ok) {
        setLoadError(res.message);
        return;
      }
      const next = {} as PrintDraft;
      for (const field of FIELDS) {
        const value = res.data.settings.find((s) => s.key === field.key)?.value;
        if (typeof value !== "string") {
          setLoadError(
            `Mention indisponible : ${field.label}. Réessayez après vérification de l’API.`,
          );
          return;
        }
        // Keep empty overrides; defaults are supplied by the API, never duplicated here.
        next[field.key] = value;
      }
      setDraft(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [canCompanyWrite, reload]);

  async function save() {
    if (!canCompanyWrite || !draft || busy) return;
    setSaveError(null);
    setSaved(false);
    const invalid = FIELDS.find(
      (field) => draft[field.key].length > field.maxLength,
    );
    if (invalid) {
      setSaveError(
        `${invalid.label} : ${invalid.maxLength} caractères maximum.`,
      );
      return;
    }
    setBusy(true);
    try {
      for (const field of FIELDS) {
        const res = await putCompanySetting(field.key, draft[field.key]);
        if (!res.ok) {
          setSaveError(
            `${field.label} : ${res.message} L’enregistrement peut être partiel. Votre saisie est conservée ; réessayez Enregistrer.`,
          );
          return;
        }
      }
      setSaved(true);
    } catch {
      setSaveError(
        "Enregistrement non confirmé, éventuellement partiel. Votre saisie est conservée ; réessayez Enregistrer.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!canCompanyWrite) return null;

  return (
    <section className="space-y-3" aria-labelledby="invoice-print-heading">
      <div>
        <h2
          id="invoice-print-heading"
          className="text-[length:var(--a-text-md)] font-medium text-a-accent"
        >
          Facturation — mentions imprimées
        </h2>
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Textes imprimés uniquement. Aucun calcul automatique de pénalité.
        </p>
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Paramètres de la société. Laissez un texte vide pour masquer la
          mention correspondante.
        </p>
        <p className="mt-2 text-[length:var(--a-text-xs)] text-a-warning">
          CGV du modèle à faire valider humainement avant utilisation. Ces
          textes ne constituent pas une certification juridique.
        </p>
      </div>
      {loadError ? (
        <AErrorState
          message={loadError}
          retryable
          onRetry={() => setReload((n) => n + 1)}
        />
      ) : !draft ? (
        <ASkeleton className="h-48 w-full" />
      ) : (
        <>
          {FIELDS.map((field) => (
            <label key={field.key} className="block space-y-1">
              <span className="text-[length:var(--a-text-sm)] text-a-fg">
                {field.label}
              </span>
              <textarea
                value={draft[field.key]}
                rows={field.rows}
                maxLength={field.maxLength}
                disabled={busy}
                aria-describedby={`${field.key}-limit`}
                onChange={(e) => {
                  setDraft({ ...draft, [field.key]: e.target.value });
                  setSaved(false);
                  setSaveError(null);
                }}
                className="w-full resize-y rounded-lg bg-a-surface-3 px-3 py-2 text-[length:var(--a-text-sm)] text-a-fg outline-none focus:ring-2 focus:ring-a-accent/30 disabled:opacity-60"
              />
              <span
                id={`${field.key}-limit`}
                className="block text-[length:var(--a-text-xs)] text-a-fg-muted"
              >
                {draft[field.key].length} / {field.maxLength} caractères
              </span>
            </label>
          ))}
          {saveError ? <AErrorState message={saveError} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <AButton
              type="button"
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? "Enregistrement…" : "Enregistrer les mentions"}
            </AButton>
            {saved ? (
              <p
                role="status"
                className="text-[length:var(--a-text-xs)] text-a-success"
              >
                Mentions imprimées enregistrées pour la société.
              </p>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

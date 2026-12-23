"use client";

import { useEffect, useState } from "react";
import { AButton, AErrorState, ASkeleton } from "@/components/a";
import { fetchEffectiveSettings, putCompanySetting } from "@/lib/settings";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal } from "@/lib/i18n/format";

const PRICE_KEYS = {
  small: "delivery.crates.small_price",
  large: "delivery.crates.large_price",
} as const;

type PriceDraft = { small: string; large: string };

function formatPrice(value: unknown): string {
  const parsed =
    typeof value === "string" ? Number(value) : typeof value === "number" ? value : 0;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed.toFixed(3) : "0.000";
}

export function PrefsDeliveryCratesPanel({
  canCompanyWrite,
}: {
  canCompanyWrite: boolean;
}) {
  const locale = useIntlLocale();
  const [draft, setDraft] = useState<PriceDraft | null>(null);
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
      const valueOf = (key: string) =>
        res.data.settings.find((setting) => setting.key === key)?.value;
      setDraft({
        small: formatPrice(valueOf(PRICE_KEYS.small)),
        large: formatPrice(valueOf(PRICE_KEYS.large)),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [canCompanyWrite, reload]);

  async function save() {
    if (!canCompanyWrite || !draft || busy) return;
    setSaveError(null);
    setSaved(false);
    const small = Number(draft.small);
    const large = Number(draft.large);
    if (!Number.isFinite(small) || small < 0 || small > 10000) {
      setSaveError("Prix petit format invalide (0 à 10 000 TND).");
      return;
    }
    if (!Number.isFinite(large) || large < 0 || large > 10000) {
      setSaveError("Prix grand format invalide (0 à 10 000 TND).");
      return;
    }
    setBusy(true);
    try {
      for (const [key, value] of [
        [PRICE_KEYS.small, small],
        [PRICE_KEYS.large, large],
      ] as const) {
        const res = await putCompanySetting(key, value.toFixed(3));
        if (!res.ok) {
          setSaveError(
            `${key} : ${res.message} L’enregistrement peut être partiel ; votre saisie est conservée.`,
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
    <section className="space-y-3" aria-labelledby="delivery-crates-heading">
      <div>
        <h2
          id="delivery-crates-heading"
          className="text-[length:var(--a-text-md)] font-medium text-a-accent"
        >
          Livraison — prix des caisses
        </h2>
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Prix unitaires utilisés pour valoriser le manque de caisses et le
          montant à recouvrer sur chaque livreur. Devise TND.
        </p>
      </div>
      {loadError ? (
        <AErrorState message={loadError} retryable onRetry={() => setReload((n) => n + 1)} />
      ) : !draft ? (
        <ASkeleton className="h-32 w-full" />
      ) : (
        <>
          <div className="grid max-w-xl gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[length:var(--a-text-sm)] text-a-fg">
                Prix caisse petit format
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step="0.001"
                  inputMode="decimal"
                  value={draft.small}
                  disabled={busy}
                  onChange={(e) => {
                    setDraft({ ...draft, small: e.target.value });
                    setSaved(false);
                    setSaveError(null);
                  }}
                  className="a-input a-mono a-tabular h-10 w-full text-right"
                />
                <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">TND</span>
              </div>
              <span className="block text-[length:var(--a-text-xs)] text-a-fg-subtle">
                <span className="a-mono">{PRICE_KEYS.small}</span>
              </span>
            </label>
            <label className="block space-y-1">
              <span className="text-[length:var(--a-text-sm)] text-a-fg">
                Prix caisse grand format
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step="0.001"
                  inputMode="decimal"
                  value={draft.large}
                  disabled={busy}
                  onChange={(e) => {
                    setDraft({ ...draft, large: e.target.value });
                    setSaved(false);
                    setSaveError(null);
                  }}
                  className="a-input a-mono a-tabular h-10 w-full text-right"
                />
                <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">TND</span>
              </div>
              <span className="block text-[length:var(--a-text-xs)] text-a-fg-subtle">
                <span className="a-mono">{PRICE_KEYS.large}</span>
              </span>
            </label>
          </div>
          <p className="max-w-xl text-[length:var(--a-text-xs)] text-a-fg-muted">
            Exemple : 3 petites caisses manquantes au prix de {formatIntlDecimal(draft.small || 0, locale)} TND
            = {money(3 * Number(draft.small || 0), locale)} retenus sur le livreur.
          </p>
          {saveError ? <AErrorState message={saveError} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <AButton
              type="button"
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? "Enregistrement…" : "Enregistrer les prix"}
            </AButton>
            {saved ? (
              <p role="status" className="text-[length:var(--a-text-xs)] text-a-success">
                Prix des caisses enregistrés pour la société.
              </p>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

function money(value: number, locale: string): string {
  return `${formatIntlDecimal(value, locale)} TND`;
}

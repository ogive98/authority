"use client";

import { useCountUp } from "@/hooks/use-count-up";
import { useHydratedLocale } from "@/stores/locale-store";

type ParsedDisplay = {
  prefix: string;
  num: number;
  decimals: number;
  suffix: string;
};

/** Extrait la partie numérique d'un libellé déjà formaté (« 1 764,640 TND »). */
export function parseDisplayNumber(value: string): ParsedDisplay | null {
  const match = value.match(/^(\s*)(-?[\d\u00A0\u202F .,]*\d)(.*)$/s);
  if (!match) return null;
  const raw = match[2];
  if (!/\d/.test(raw)) return null;
  const comma = raw.lastIndexOf(",");
  const decimals = comma >= 0 ? raw.length - comma - 1 : 0;
  const normalized = raw
    .replace(/[\s\u00A0\u202F]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return { prefix: match[1], num, decimals, suffix: match[3] };
}

function formatDisplay(
  parsed: ParsedDisplay,
  num: number,
  locale: "fr" | "it",
): string {
  const formatted = num.toLocaleString(locale === "it" ? "it-IT" : "fr-TN", {
    minimumFractionDigits: parsed.decimals,
    maximumFractionDigits: parsed.decimals,
  });
  return `${parsed.prefix}${formatted}${parsed.suffix}`;
}

/** Version chaîne animée de zéro à la cible (pour texte SVG, libellés…). */
export function useCountUpDisplay(value: string): string {
  const locale = useHydratedLocale();
  const parsed = parseDisplayNumber(value);
  const animated = useCountUp(parsed ? parsed.num : 0);
  if (!parsed) return value;
  return formatDisplay(parsed, animated, locale);
}

/**
 * Affiche un montant/compteur formaté en partant de zéro jusqu'à sa valeur
 * à l'ouverture ; la valeur finale reste lisible par les lecteurs d'écran.
 */
export function CountUpText({ value }: { value: string }) {
  const shown = useCountUpDisplay(value);
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{value}</span>
    </>
  );
}

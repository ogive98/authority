"use client";

import { useHydratedLocale } from "@/stores/locale-store";
import { intlLocale } from "@/lib/i18n/format";

/**
 * BCP 47 tag for date/number formatting, hydration-safe (fr-TN on the server
 * and during hydration, then the stored locale after mount).
 */
export function useIntlLocale(): string {
  return intlLocale(useHydratedLocale());
}

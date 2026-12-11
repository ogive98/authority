export type ShellLocale = "fr" | "it";

export const LOCALE_COOKIE = "authority_locale";
export const DEFAULT_LOCALE: ShellLocale = "fr";

/** Account locales use full tags (fr-TN, it-IT) — map by prefix. */
export function normalizeLocale(value: string | null | undefined): ShellLocale {
  return value?.toLowerCase().startsWith("it") ? "it" : DEFAULT_LOCALE;
}

/** Client only — keeps the server-rendered locale in sync with the store. */
export function writeLocaleCookie(locale: ShellLocale) {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

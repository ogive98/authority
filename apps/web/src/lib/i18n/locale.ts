export type ShellLocale = "fr" | "it";

export const LOCALE_COOKIE = "authority_locale";
export const DEFAULT_LOCALE: ShellLocale = "it";

export function normalizeLocale(value: string | null | undefined): ShellLocale {
  return value === "fr" ? "fr" : DEFAULT_LOCALE;
}

/** Client only — keeps the server-rendered locale in sync with the store. */
export function writeLocaleCookie(locale: ShellLocale) {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

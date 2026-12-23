import type { ShellLocale } from "@/lib/i18n/locale";

export type IntlLocaleInput = ShellLocale | string;

/** BCP 47 tag used for dates and numbers (account locales fr-TN / it-IT). */
export function intlLocale(locale: IntlLocaleInput): string {
  if (locale === "it") return "it-IT";
  if (locale === "fr") return "fr-TN";
  return locale;
}

export function formatIntlNumber(
  value: number,
  locale: IntlLocaleInput,
  options?: Intl.NumberFormatOptions,
): string {
  return value.toLocaleString(intlLocale(locale), options);
}

export function formatIntlDate(
  value: Date | string | number,
  locale: IntlLocaleInput,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(intlLocale(locale), options);
}

export function formatIntlDateTime(
  value: Date | string | number,
  locale: IntlLocaleInput,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(intlLocale(locale), options);
}

export function formatIntlTime(
  value: Date | string | number,
  locale: IntlLocaleInput,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString(intlLocale(locale), options);
}

/** Fixed-decimal number with the locale's separators (default 3 decimals, as used for TND and quantities). */
export function formatIntlDecimal(
  value: number | string | null | undefined,
  locale: IntlLocaleInput,
  digits = 3,
): string {
  if (value == null) return "—";
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "—";
  return formatIntlNumber(n, locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

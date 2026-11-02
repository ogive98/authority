import type { AnalyticsGranularity } from "@/lib/analytics";

export function localeTag(locale: string): string {
  return locale === "it" ? "it-IT" : "fr-TN";
}

export function formatMoney(value: number, locale: string): string {
  return `${value.toLocaleString(localeTag(locale), {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })} TND`;
}

export function formatInt(value: number, locale: string): string {
  return value.toLocaleString(localeTag(locale));
}

export function formatQty(value: number, locale: string): string {
  return value.toLocaleString(localeTag(locale), { maximumFractionDigits: 3 });
}

export function formatLiters(value: number, locale: string): string {
  return `${value.toLocaleString(localeTag(locale), {
    maximumFractionDigits: 1,
  })} L`;
}

export function formatKm(value: number, locale: string): string {
  return `${value.toLocaleString(localeTag(locale), {
    maximumFractionDigits: 0,
  })} km`;
}

export function formatPct(value: number | null, locale: string): string {
  if (value == null) return "—";
  return `${value.toLocaleString(localeTag(locale), {
    maximumFractionDigits: 1,
  })} %`;
}

export function formatHours(value: number | null, locale: string): string {
  if (value == null) return "—";
  return `${value.toLocaleString(localeTag(locale), {
    maximumFractionDigits: 1,
  })} h`;
}

export function formatDays(value: number | null, locale: string): string {
  if (value == null) return "—";
  return `${value.toLocaleString(localeTag(locale), {
    maximumFractionDigits: 1,
  })} j`;
}

export function formatBucket(
  bucket: string,
  granularity: AnalyticsGranularity,
  locale: string,
): string {
  const date = new Date(`${bucket}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return bucket;
  const tag = localeTag(locale);
  if (granularity === "month") {
    return date.toLocaleDateString(tag, {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    });
  }
  return date.toLocaleDateString(tag, {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });
}

export function formatDate(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(localeTag(locale), {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    timeZone: "UTC",
  });
}

export function formatAsOf(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(localeTag(locale), {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Percentage change vs previous period — null when the base is zero. */
export function deltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function deltaLabel(
  current: number,
  previous: number,
  locale: string,
): string | undefined {
  const delta = deltaPct(current, previous);
  if (delta == null) return undefined;
  const formatted = delta.toLocaleString(localeTag(locale), {
    maximumFractionDigits: 1,
  });
  return `${delta > 0 ? "+" : ""}${formatted} %`;
}

export function deltaTone(
  current: number,
  previous: number,
): "success" | "danger" | "neutral" {
  const delta = deltaPct(current, previous);
  if (delta == null || delta === 0) return "neutral";
  return delta > 0 ? "success" : "danger";
}

/** Client-side CSV export — semicolon separator, UTF-8 BOM for Excel. */
export function downloadCsv(
  filename: string,
  rows: Array<Array<string | number | null | undefined>>,
): void {
  const escape = (value: string | number | null | undefined): string => {
    const text = value == null ? "" : String(value);
    return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = `\uFEFF${rows.map((row) => row.map(escape).join(";")).join("\r\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

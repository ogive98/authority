/**
 * Pure helpers for the statistics enrichment layer:
 * peak / trough zone detection, series analysis and the "Rapport express".
 * Everything is derived from the real series/KPIs returned by the API — no
 * business number is invented.
 */

import type { AnalyticsGranularity } from "@/lib/analytics";
import { deltaPct } from "@/lib/analytics-format";
import { formatIntlNumber, type IntlLocaleInput } from "@/lib/i18n/format";

export type InsightPoint = { bucket: string; value: number };
export type InsightZoneKind = "peak" | "trough";

export type InsightZone = {
  kind: InsightZoneKind;
  fromIndex: number;
  toIndex: number;
  fromBucket: string;
  toBucket: string;
};

export type SeriesPeak = { index: number; bucket: string; value: number };

export type SeriesAnalysis = {
  count: number;
  activeCount: number;
  total: number;
  average: number;
  peak: SeriesPeak | null;
  trough: SeriesPeak | null;
  firstValue: number;
  lastValue: number;
  /** Mean of the last third vs mean of the first third, in percent. */
  trendPct: number | null;
  /** Standard deviation divided by the average, in percent (null if avg 0). */
  dispersionPct: number | null;
  zones: InsightZone[];
  peakZone: InsightZone | null;
  troughZone: InsightZone | null;
};

export const GRANULARITY_OPTIONS: {
  id: AnalyticsGranularity;
  label: string;
  per: string;
  plural: string;
}[] = [
  { id: "day", label: "Jour", per: "par jour", plural: "jours" },
  { id: "week", label: "Semaine", per: "par semaine", plural: "semaines" },
  { id: "month", label: "Mois", per: "par mois", plural: "mois" },
];

export function granularityMeta(granularity?: AnalyticsGranularity) {
  return (
    GRANULARITY_OPTIONS.find((entry) => entry.id === granularity) ??
    GRANULARITY_OPTIONS[0]
  );
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function fmtPct(value: number, digits = 1, locale: IntlLocaleInput = "fr"): string {
  return `${formatIntlNumber(value, locale, { maximumFractionDigits: digits })} %`;
}

export function formatSignedPct(
  value: number | null,
  digits = 1,
  locale: IntlLocaleInput = "fr",
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const formatted = formatIntlNumber(Math.abs(value), locale, {
    maximumFractionDigits: digits,
  });
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatted} %`;
}

function expandZone(
  points: InsightPoint[],
  center: number,
  threshold: number,
  above: boolean,
): { fromIndex: number; toIndex: number } {
  const matches = (value: number) =>
    above ? value >= threshold : value <= threshold;
  let from = center;
  let to = center;
  while (from > 0 && matches(points[from - 1].value)) from -= 1;
  while (to < points.length - 1 && matches(points[to + 1].value)) to += 1;
  return { fromIndex: from, toIndex: to };
}

/** Deterministic peak / trough / trend analysis of one time series. */
export function analyzeSeries(points: InsightPoint[]): SeriesAnalysis {
  const clean = points.map((point) => ({
    bucket: point.bucket,
    value: Number.isFinite(point.value) ? point.value : 0,
  }));
  const count = clean.length;
  const values = clean.map((point) => point.value);
  const total = values.reduce((sum, value) => sum + value, 0);
  const average = count > 0 ? total / count : 0;
  const activeCount = values.filter((value) => value !== 0).length;

  if (count === 0) {
    return {
      count: 0,
      activeCount: 0,
      total: 0,
      average: 0,
      peak: null,
      trough: null,
      firstValue: 0,
      lastValue: 0,
      trendPct: null,
      dispersionPct: null,
      zones: [],
      peakZone: null,
      troughZone: null,
    };
  }

  let peakIndex = 0;
  let troughIndex = 0;
  values.forEach((value, index) => {
    if (value > values[peakIndex]) peakIndex = index;
    if (value < values[troughIndex]) troughIndex = index;
  });

  let trendPct: number | null = null;
  if (count >= 2) {
    const window = Math.max(1, Math.floor(count / 3));
    const first = mean(values.slice(0, window));
    const last = mean(values.slice(count - window));
    trendPct = first > 0 ? deltaPct(last, first) : null;
  }

  let dispersionPct: number | null = null;
  if (average > 0) {
    const variance = mean(values.map((value) => (value - average) ** 2));
    dispersionPct = Math.round((Math.sqrt(variance) / average) * 1000) / 10;
  }

  const zones: InsightZone[] = [];
  let peakZone: InsightZone | null = null;
  let troughZone: InsightZone | null = null;
  const isFlat = values[peakIndex] === values[troughIndex] || average <= 0;
  if (!isFlat && count >= 3) {
    const peakRange = expandZone(clean, peakIndex, average * 1.1, true);
    if (values[peakIndex] > average) {
      peakZone = {
        kind: "peak",
        fromIndex: peakRange.fromIndex,
        toIndex: peakRange.toIndex,
        fromBucket: clean[peakRange.fromIndex].bucket,
        toBucket: clean[peakRange.toIndex].bucket,
      };
      zones.push(peakZone);
    }
    const troughRange = expandZone(clean, troughIndex, average * 0.9, false);
    if (values[troughIndex] < average) {
      const overlapsPeak =
        peakZone != null &&
        troughRange.fromIndex <= peakZone.toIndex &&
        troughRange.toIndex >= peakZone.fromIndex;
      if (!overlapsPeak) {
        troughZone = {
          kind: "trough",
          fromIndex: troughRange.fromIndex,
          toIndex: troughRange.toIndex,
          fromBucket: clean[troughRange.fromIndex].bucket,
          toBucket: clean[troughRange.toIndex].bucket,
        };
        zones.push(troughZone);
      }
    }
  }
  zones.sort((a, b) => a.fromIndex - b.fromIndex);

  return {
    count,
    activeCount,
    total,
    average,
    peak: {
      index: peakIndex,
      bucket: clean[peakIndex].bucket,
      value: values[peakIndex],
    },
    trough: {
      index: troughIndex,
      bucket: clean[troughIndex].bucket,
      value: values[troughIndex],
    },
    firstValue: values[0],
    lastValue: values[values.length - 1],
    trendPct,
    dispersionPct,
    zones,
    peakZone,
    troughZone,
  };
}

/** Tone to tint one bucket (columns / bars) according to detected zones. */
export function zoneToneAt(
  index: number,
  zones: InsightZone[],
): "success" | "warning" | null {
  for (const zone of zones) {
    if (index >= zone.fromIndex && index <= zone.toIndex) {
      return zone.kind === "peak" ? "success" : "warning";
    }
  }
  return null;
}

export type ExpressReportInput = {
  /** French subject inserted in sentences, e.g. "le chiffre d'affaires HT". */
  subject: string;
  points: InsightPoint[];
  format: (value: number) => string;
  bucketLabel?: (bucket: string) => string;
  granularity?: AnalyticsGranularity;
  analysis?: SeriesAnalysis;
  totalOverride?: number;
  previousTotal?: number | null;
  alerts?: Array<string | null | undefined | false>;
  notes?: Array<string | null | undefined | false>;
  maxLines?: number;
};

/**
 * "Rapport express" — 3 to 6 deterministic French bullets computed from the
 * series: volume, peak, trough, trend, previous-period comparison, alerts.
 */
export function buildExpressReport(input: ExpressReportInput): string[] {
  const {
    subject,
    points,
    format,
    bucketLabel = (bucket: string) => bucket,
    granularity,
    previousTotal,
    alerts = [],
    notes = [],
    maxLines = 6,
  } = input;
  const analysis = input.analysis ?? analyzeSeries(points);
  const meta = granularityMeta(granularity);
  const total = input.totalOverride ?? analysis.total;
  const lines: string[] = [];
  const cleanAlerts = alerts.filter(
    (line): line is string => typeof line === "string" && line.length > 0,
  );
  const cleanNotes = notes.filter(
    (line): line is string => typeof line === "string" && line.length > 0,
  );

  if (analysis.activeCount > 0 && total !== 0) {
    const unit =
      analysis.count > 1 ? meta.plural : meta.plural === "mois" ? "mois" : meta.plural.replace(/s$/, "");
    lines.push(
      `Volume : ${subject} = ${format(total)} sur ${analysis.count} ${unit} (moyenne ${format(analysis.average)} ${meta.per}).`,
    );
    if (analysis.peak && analysis.peak.value > 0) {
      const share = total > 0 ? (analysis.peak.value / total) * 100 : null;
      lines.push(
        `Pointe : ${bucketLabel(analysis.peak.bucket)} avec ${format(analysis.peak.value)}${
          share != null ? ` (${fmtPct(share)} du total)` : ""
        }.`,
      );
    }
    if (analysis.trough) {
      if (analysis.average > 0 && analysis.trough.value < analysis.average) {
        const ratio = (analysis.trough.value / analysis.average) * 100;
        lines.push(
          `Creux : ${bucketLabel(analysis.trough.bucket)} avec ${format(analysis.trough.value)} (${fmtPct(ratio)} de la moyenne).`,
        );
      } else {
        lines.push("Activité régulière : aucun creux marqué sur la période.");
      }
    }
    if (analysis.trendPct != null) {
      const trend = analysis.trendPct;
      if (trend >= 1 || trend <= -1) {
        lines.push(
          `Tendance : ${trend > 0 ? "en hausse" : "en baisse"} de ${fmtPct(Math.abs(trend))} entre le début et la fin de la période.`,
        );
      } else {
        lines.push(`Tendance : stable (${formatSignedPct(trend)}) sur la période.`);
      }
    } else {
      lines.push("Tendance : non calculable (moins de deux points).");
    }
  } else {
    lines.push(`Aucune activité mesurée pour ${subject} sur la période.`);
    lines.push(
      "Lecture : vérifiez la période, les filtres actifs ou la saisie du module concerné.",
    );
  }

  if (previousTotal != null) {
    if (previousTotal > 0) {
      const delta = deltaPct(total, previousTotal);
      if (delta != null) {
        lines.push(
          `Comparaison : ${delta > 0 ? "+" : delta < 0 ? "−" : ""}${fmtPct(Math.abs(delta))} par rapport à la période précédente (${format(previousTotal)}).`,
        );
      }
    } else if (total > 0) {
      lines.push(
        "Comparaison : aucune base sur la période précédente (0).",
      );
    }
  }

  for (const alert of cleanAlerts) {
    lines.push(`Point d'attention : ${alert}`);
  }
  for (const note of cleanNotes) {
    lines.push(note);
  }
  return lines.slice(0, Math.max(3, maxLines));
}

export type ComparativeInput = {
  label: string;
  current: number;
  reference: number | null | undefined;
  format: (value: number) => string;
  invert?: boolean;
  referenceLabel?: string;
};

export type ComparativeRow = {
  label: string;
  current: number;
  reference: number | null;
  deltaPct: number | null;
  tone: "success" | "danger" | "neutral";
  display: string;
  referenceDisplay: string | null;
  hint: string;
};

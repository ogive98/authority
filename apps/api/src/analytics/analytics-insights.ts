/**
 * Additive series insights — peak / trough zones, average, trend.
 * Purely derived from the series already returned by the analytics service:
 * no extra Prisma query, no business number invented.
 */

export type SeriesInsightPoint = { bucket: string; value: number };

export type SeriesInsightZoneDto = {
  kind: 'peak' | 'trough';
  fromBucket: string;
  toBucket: string;
  fromIndex: number;
  toIndex: number;
};

export type SeriesInsightsDto = {
  points: number;
  activePoints: number;
  total: number;
  average: number;
  peak: { bucket: string; value: number; index: number } | null;
  trough: { bucket: string; value: number; index: number } | null;
  /** Mean of the last third vs mean of the first third, in percent (null if base is 0). */
  trendPct: number | null;
  zones: SeriesInsightZoneDto[];
};

function roundInsight(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function roundPct(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 10;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function expandZone(
  points: SeriesInsightPoint[],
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

/** Deterministic peak/trough analysis shared by every time-series endpoint. */
export function seriesInsights(
  points: SeriesInsightPoint[],
): SeriesInsightsDto {
  const count = points.length;
  const values = points.map((point) =>
    Number.isFinite(point.value) ? point.value : 0,
  );
  const total = values.reduce((sum, value) => sum + value, 0);
  const average = count > 0 ? total / count : 0;
  const activePoints = values.filter((value) => value !== 0).length;

  if (count === 0) {
    return {
      points: 0,
      activePoints: 0,
      total: 0,
      average: 0,
      peak: null,
      trough: null,
      trendPct: null,
      zones: [],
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
    trendPct = first > 0 ? roundPct(((last - first) / first) * 100) : null;
  }

  const zones: SeriesInsightZoneDto[] = [];
  const isFlat = values[peakIndex] === values[troughIndex] || average <= 0;
  if (!isFlat && count >= 3) {
    const peakZone = expandZone(points, peakIndex, average * 1.1, true);
    if (values[peakIndex] > average) {
      zones.push({
        kind: 'peak',
        fromBucket: points[peakZone.fromIndex].bucket,
        toBucket: points[peakZone.toIndex].bucket,
        fromIndex: peakZone.fromIndex,
        toIndex: peakZone.toIndex,
      });
    }
    const troughZone = expandZone(points, troughIndex, average * 0.9, false);
    if (values[troughIndex] < average) {
      const overlapsPeak =
        troughZone.fromIndex <= peakZone.toIndex &&
        troughZone.toIndex >= peakZone.fromIndex;
      if (!overlapsPeak) {
        zones.push({
          kind: 'trough',
          fromBucket: points[troughZone.fromIndex].bucket,
          toBucket: points[troughZone.toIndex].bucket,
          fromIndex: troughZone.fromIndex,
          toIndex: troughZone.toIndex,
        });
      }
    }
  }

  return {
    points: count,
    activePoints,
    total: roundInsight(total),
    average: roundInsight(average),
    peak: {
      bucket: points[peakIndex].bucket,
      value: roundInsight(values[peakIndex]),
      index: peakIndex,
    },
    trough: {
      bucket: points[troughIndex].bucket,
      value: roundInsight(values[troughIndex]),
      index: troughIndex,
    },
    trendPct,
    zones: zones.sort((a, b) => a.fromIndex - b.fromIndex),
  };
}

type SeriesCarrier = {
  series?: unknown;
};

/**
 * Attaches `insights` to a stats payload when it exposes a `series` array.
 * Existing fields are untouched — strictly additive & backwards compatible.
 */
export function attachSeriesInsights<T extends SeriesCarrier>(
  result: T,
  valueKey: string,
): T & { insights?: SeriesInsightsDto } {
  if (!result || !Array.isArray(result.series)) return result;
  const points: SeriesInsightPoint[] = [];
  for (const raw of result.series as Array<Record<string, unknown>>) {
    if (!raw || typeof raw !== 'object') continue;
    const bucket = typeof raw.bucket === 'string' ? raw.bucket : null;
    if (!bucket) continue;
    const value = Number(raw[valueKey]);
    points.push({ bucket, value: Number.isFinite(value) ? value : 0 });
  }
  if (points.length === 0) return result;
  return { ...result, insights: seriesInsights(points) };
}

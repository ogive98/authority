import { tunisDateIso } from '../common/tunis-date';
export const FUEL_MIN_KPI_DISTANCE_KM = 30;
export const FUEL_MIN_RELIABLE_DISTANCE_KM = 150;
export const FUEL_MIN_ALERT_DISTANCE_KM = 300;
export const FUEL_ROLLING_READINGS = 7;

export type FuelFillType = 'FULL' | 'PARTIAL';

export type FuelCalibrationPoint = {
  percent: number;
  liters: number;
};

export type FuelVehicleParams = {
  tankCapacityL: number | null;
  consumptionRefL100: number | null;
  gaugeCalibration: FuelCalibrationPoint[] | null;
  reeferConsumptionLh: number | null;
  reeferHoursPerDay: number | null;
  alertThresholdPct: number;
};

export type FuelReadingInput = {
  readOn: string;
  odometerKm: number;
  gaugePercent: number;
  litersInTank: number | null;
};

export type FuelLogInput = {
  occurredAt: string;
  liters: number;
  amountTnd: number | null;
  odometerKm: number | null;
  fillType: FuelFillType | null;
};

export type FuelAlertCode =
  | 'OVER_CONSUMPTION'
  | 'LOW_AUTONOMY'
  | 'MISSING_READING'
  | 'UNLOGGED_FILL'
  | 'LITERS_OVER_TANK'
  | 'GAUGE_MISMATCH'
  | 'ODOMETER_REGRESSION'
  | 'MISSING_TANK_CAPACITY';

export type FuelAlert = {
  code: FuelAlertCode;
  tone: 'warning' | 'danger';
  date: string | null;
  actualL100?: number;
  referenceL100?: number;
  thresholdPct?: number;
  days?: number;
  liters?: number;
  tankCapacityL?: number;
  autonomyKm?: number;
  gaugePercent?: number;
  odometerKm?: number;
};

export type FuelWindowStats = {
  startReadOn: string;
  endReadOn: string;
  distanceKm: number;
  days: number;
  litersAdded: number;
  amountTnd: number;
  litersConsumed: number;
  consumptionL100: number | null;
};

export type FuelSeriesPoint = {
  date: string;
  consumptionL100: number | null;
  gaugePercent: number;
  odometerKm: number;
  litersInTank: number | null;
};

export type FuelMonthPoint = {
  month: string;
  liters: number;
  amountTnd: number;
  distanceKm: number;
  consumptionL100: number | null;
};

export type FuelFillPoint = {
  occurredAt: string;
  liters: number;
  amountTnd: number | null;
  odometerKm: number | null;
  fillType: FuelFillType | null;
  distanceKm: number | null;
  consumptionL100: number | null;
  pricePerLiter: number | null;
};

export type FuelStats = {
  available: boolean;
  reliable: boolean;
  from: string;
  to: string;
  reference: {
    baseL100: number | null;
    reeferL100: number | null;
    totalL100: number | null;
    thresholdPct: number;
  };
  latest: {
    readOn: string | null;
    odometerKm: number | null;
    gaugePercent: number | null;
    litersInTank: number | null;
    autonomyKm: number | null;
    daysSinceReading: number | null;
  };
  kpis: {
    consumptionL100: number | null;
    variancePct: number | null;
    distanceKm: number;
    litersConsumed: number;
    litersPurchased: number;
    amountTnd: number;
    costPer100Km: number | null;
    pricePerLiter: number | null;
    fills: number;
    fullFills: number;
    partialFills: number;
  };
  window: FuelWindowStats | null;
  series: FuelSeriesPoint[];
  months: FuelMonthPoint[];
  fills: FuelFillPoint[];
  alerts: FuelAlert[];
};

const DAY_MS = 86_400_000;

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function dayStart(date: string): number {
  return Date.parse(`${date}T00:00:00.000Z`);
}

function dateOnly(value: Date): string {
  return tunisDateIso(value);
}

function fillDate(fill: FuelLogInput): string {
  return fill.occurredAt.slice(0, 10);
}

export function normalizeCalibration(
  raw: unknown,
): FuelCalibrationPoint[] | null {
  if (!Array.isArray(raw)) return null;
  const points: FuelCalibrationPoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const percent = Number((item as { percent?: unknown }).percent);
    const liters = Number((item as { liters?: unknown }).liters);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) continue;
    if (!Number.isFinite(liters) || liters < 0) continue;
    points.push({ percent: Math.round(percent), liters: round(liters, 3) });
  }
  if (points.length === 0) return null;
  points.sort((a, b) => a.percent - b.percent);
  const deduped: FuelCalibrationPoint[] = [];
  for (const point of points) {
    if (deduped[deduped.length - 1]?.percent === point.percent) {
      deduped[deduped.length - 1] = point;
    } else {
      deduped.push(point);
    }
  }
  return deduped;
}

function curve(params: FuelVehicleParams): FuelCalibrationPoint[] {
  const capacity =
    params.tankCapacityL && params.tankCapacityL > 0
      ? params.tankCapacityL
      : null;
  const points: FuelCalibrationPoint[] = [];
  if (capacity !== null) {
    points.push({ percent: 0, liters: 0 });
    points.push({ percent: 100, liters: capacity });
  }
  points.push(...(params.gaugeCalibration ?? []));
  points.sort((a, b) => a.percent - b.percent);
  const byPercent = new Map<number, FuelCalibrationPoint>();
  for (const point of points) {
    byPercent.set(point.percent, point);
  }
  return [...byPercent.values()].sort((a, b) => a.percent - b.percent);
}

export function estimateLitersFromGauge(
  percent: number,
  params: FuelVehicleParams,
): number | null {
  const points = curve(params);
  if (points.length < 2) return null;
  const value = Number.isFinite(percent)
    ? Math.min(100, Math.max(0, percent))
    : 0;
  const first = points[0];
  const last = points[points.length - 1];
  let liters: number;
  if (value <= first.percent) {
    liters = first.liters;
  } else if (value >= last.percent) {
    liters = last.liters;
  } else {
    liters = first.liters;
    for (let index = 1; index < points.length; index += 1) {
      const left = points[index - 1];
      const right = points[index];
      if (value <= right.percent) {
        const span = right.percent - left.percent;
        const ratio = span === 0 ? 0 : (value - left.percent) / span;
        liters = left.liters + (right.liters - left.liters) * ratio;
        break;
      }
    }
  }
  const capacity = params.tankCapacityL;
  if (capacity !== null && capacity > 0) {
    liters = Math.min(liters, capacity * 1.05);
  }
  return round(Math.max(0, liters), 3);
}

export function readingLiters(
  reading: FuelReadingInput,
  params: FuelVehicleParams,
): number | null {
  if (
    reading.litersInTank !== null &&
    Number.isFinite(reading.litersInTank) &&
    reading.litersInTank >= 0
  ) {
    const capacity = params.tankCapacityL;
    return capacity !== null && capacity > 0
      ? Math.min(reading.litersInTank, capacity * 1.05)
      : reading.litersInTank;
  }
  return estimateLitersFromGauge(reading.gaugePercent, params);
}

function fillsBetween(
  fills: FuelLogInput[],
  startReadOn: string,
  endReadOn: string,
): FuelLogInput[] {
  // Readings are taken in the morning: fills on the start day happen after it
  // and count; fills on the end day are already reflected in the tank level.
  return fills.filter((fill) => {
    const date = fillDate(fill);
    return date >= startReadOn && date < endReadOn;
  });
}

function computeWindow(
  start: FuelReadingInput,
  end: FuelReadingInput,
  fills: FuelLogInput[],
  params: FuelVehicleParams,
): FuelWindowStats | null {
  const distanceKm = end.odometerKm - start.odometerKm;
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return null;
  const startLiters = readingLiters(start, params);
  const endLiters = readingLiters(end, params);
  if (startLiters === null || endLiters === null) return null;
  const included = fillsBetween(fills, start.readOn, end.readOn);
  const litersAdded = included.reduce((sum, fill) => sum + fill.liters, 0);
  const amountTnd = included.reduce(
    (sum, fill) => sum + (fill.amountTnd ?? 0),
    0,
  );
  const litersConsumed = startLiters + litersAdded - endLiters;
  const days = Math.max(
    1,
    (dayStart(end.readOn) - dayStart(start.readOn)) / DAY_MS,
  );
  return {
    startReadOn: start.readOn,
    endReadOn: end.readOn,
    distanceKm: round(distanceKm, 3),
    days: round(days, 2),
    litersAdded: round(litersAdded, 3),
    amountTnd: round(amountTnd, 3),
    litersConsumed: round(litersConsumed, 3),
    consumptionL100:
      litersConsumed > 0 ? round((litersConsumed / distanceKm) * 100, 2) : null,
  };
}

function referenceFor(
  params: FuelVehicleParams,
  window: FuelWindowStats | null,
): {
  baseL100: number | null;
  reeferL100: number | null;
  totalL100: number | null;
} {
  const base =
    params.consumptionRefL100 !== null && params.consumptionRefL100 > 0
      ? params.consumptionRefL100
      : null;
  let reefer: number | null = null;
  if (
    base !== null &&
    window !== null &&
    window.distanceKm > 0 &&
    params.reeferConsumptionLh !== null &&
    params.reeferConsumptionLh > 0 &&
    params.reeferHoursPerDay !== null &&
    params.reeferHoursPerDay > 0
  ) {
    const kmPerDay = window.distanceKm / window.days;
    if (kmPerDay >= 5) {
      const extraPerDay = params.reeferConsumptionLh * params.reeferHoursPerDay;
      reefer = round((extraPerDay / kmPerDay) * 100, 2);
    }
  }
  return {
    baseL100: base,
    reeferL100: reefer,
    totalL100: base === null ? null : round(base + (reefer ?? 0), 2),
  };
}

function monthBounds(month: string): { start: string; end: string } {
  const [yearRaw, monthRaw] = month.split('-');
  const year = Number(yearRaw);
  const index = Number(monthRaw) - 1;
  const start = new Date(Date.UTC(year, index, 1));
  const end = new Date(Date.UTC(year, index + 1, 0));
  return { start: dateOnly(start), end: dateOnly(end) };
}

function monthsBetween(from: string, to: string): string[] {
  const start = new Date(`${from.slice(0, 7)}-01T00:00:00.000Z`);
  const end = new Date(`${to.slice(0, 7)}-01T00:00:00.000Z`);
  const months: string[] = [];
  for (
    let cursor = start;
    cursor.getTime() <= end.getTime();
    cursor = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1),
    )
  ) {
    months.push(cursor.toISOString().slice(0, 7));
  }
  return months;
}

function alertFor(
  code: FuelAlertCode,
  tone: 'warning' | 'danger',
  date: string | null,
  extra: Omit<FuelAlert, 'code' | 'tone' | 'date'> = {},
): FuelAlert {
  return { code, tone, date, ...extra };
}

export function computeFuelStats(input: {
  params: FuelVehicleParams;
  readings: FuelReadingInput[];
  fills: FuelLogInput[];
  from: string;
  to: string;
  today: string;
}): FuelStats {
  const { params, from, to, today } = input;
  const readings = [...input.readings]
    .filter(
      (reading) =>
        Number.isFinite(reading.odometerKm) &&
        reading.odometerKm >= 0 &&
        reading.readOn >= from.slice(0, 10) &&
        reading.readOn <= to.slice(0, 10),
    )
    .sort((a, b) => a.readOn.localeCompare(b.readOn));
  const fills = [...input.fills]
    .filter((fill) => fill.liters > 0)
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));

  let start: FuelReadingInput | null = null;
  let end: FuelReadingInput | null = null;
  if (readings.length >= 2) {
    start = readings[0];
    end = readings[readings.length - 1];
  }
  const window = start && end ? computeWindow(start, end, fills, params) : null;
  const reference = referenceFor(params, window);
  const distanceKm = window?.distanceKm ?? 0;

  const periodFills = fills.filter((fill) => {
    const date = fillDate(fill);
    return date >= from.slice(0, 10) && date <= to.slice(0, 10);
  });
  const litersPurchased = periodFills.reduce(
    (sum, fill) => sum + fill.liters,
    0,
  );
  const amountTnd = periodFills.reduce(
    (sum, fill) => sum + (fill.amountTnd ?? 0),
    0,
  );
  const fullFills = periodFills.filter(
    (fill) => fill.fillType === 'FULL',
  ).length;
  const partialFills = periodFills.filter(
    (fill) => fill.fillType !== 'FULL',
  ).length;

  const consumptionL100 =
    window !== null && window.distanceKm >= FUEL_MIN_KPI_DISTANCE_KM
      ? window.consumptionL100
      : null;
  const reliable = distanceKm >= FUEL_MIN_RELIABLE_DISTANCE_KM;

  const series: FuelSeriesPoint[] = readings.map((reading, index) => {
    const windowStart = readings[Math.max(0, index - FUEL_ROLLING_READINGS)];
    const rolling =
      index > 0 ? computeWindow(windowStart, reading, fills, params) : null;
    return {
      date: reading.readOn,
      consumptionL100:
        rolling && rolling.distanceKm >= FUEL_MIN_KPI_DISTANCE_KM
          ? rolling.consumptionL100
          : null,
      gaugePercent: reading.gaugePercent,
      odometerKm: reading.odometerKm,
      litersInTank: readingLiters(reading, params),
    };
  });

  const months: FuelMonthPoint[] = [];
  for (const month of monthsBetween(from, to)) {
    const bounds = monthBounds(month);
    const first =
      readings.find((reading) => reading.readOn >= bounds.start) ??
      [...readings]
        .reverse()
        .find((reading) => reading.readOn <= bounds.start) ??
      null;
    const last =
      [...readings]
        .reverse()
        .find(
          (reading) =>
            reading.readOn >= bounds.start && reading.readOn <= bounds.end,
        ) ?? null;
    if (!first || !last || last.readOn <= first.readOn) continue;
    const monthWindow = computeWindow(first, last, fills, params);
    const monthFills = fills.filter((fill) => {
      const date = fillDate(fill);
      return date >= bounds.start && date <= bounds.end;
    });
    months.push({
      month,
      liters: round(
        monthFills.reduce((sum, fill) => sum + fill.liters, 0),
        3,
      ),
      amountTnd: round(
        monthFills.reduce((sum, fill) => sum + (fill.amountTnd ?? 0), 0),
        3,
      ),
      distanceKm: monthWindow?.distanceKm ?? 0,
      consumptionL100: monthWindow?.consumptionL100 ?? null,
    });
  }

  const fillPoints: FuelFillPoint[] = [];
  for (const fill of periodFills) {
    const index = fills.indexOf(fill);
    const previous = index > 0 ? fills[index - 1] : null;
    const distance =
      previous?.odometerKm != null && fill.odometerKm != null
        ? fill.odometerKm - previous.odometerKm
        : null;
    fillPoints.push({
      occurredAt: fill.occurredAt,
      liters: round(fill.liters, 3),
      amountTnd: fill.amountTnd === null ? null : round(fill.amountTnd, 3),
      odometerKm: fill.odometerKm,
      fillType: fill.fillType,
      distanceKm: distance !== null && distance > 0 ? round(distance, 3) : null,
      consumptionL100:
        distance !== null && distance > 0
          ? round((fill.liters / distance) * 100, 2)
          : null,
      pricePerLiter:
        fill.amountTnd !== null && fill.liters > 0
          ? round(fill.amountTnd / fill.liters, 3)
          : null,
    });
  }

  const latest = readings.length > 0 ? readings[readings.length - 1] : null;
  const latestLiters = latest ? readingLiters(latest, params) : null;
  const averageForRange = consumptionL100 ?? reference.totalL100;
  const autonomyKm =
    latestLiters !== null && averageForRange !== null && averageForRange > 0
      ? round((latestLiters / averageForRange) * 100, 0)
      : null;
  const daysSinceReading =
    latest === null
      ? null
      : Math.max(
          0,
          Math.floor((dayStart(today) - dayStart(latest.readOn)) / DAY_MS),
        );

  const alerts: FuelAlert[] = [];

  if (
    latest !== null &&
    params.tankCapacityL === null &&
    !params.gaugeCalibration
  ) {
    alerts.push(
      alertFor('MISSING_TANK_CAPACITY', 'warning', latest.readOn, {
        gaugePercent: latest.gaugePercent,
      }),
    );
  }

  if (
    window !== null &&
    window.distanceKm >= FUEL_MIN_ALERT_DISTANCE_KM &&
    window.consumptionL100 !== null &&
    reference.totalL100 !== null
  ) {
    const limit = reference.totalL100 * (1 + params.alertThresholdPct / 100);
    if (window.consumptionL100 > limit) {
      alerts.push(
        alertFor('OVER_CONSUMPTION', 'warning', window.endReadOn, {
          actualL100: window.consumptionL100,
          referenceL100: reference.totalL100,
          thresholdPct: params.alertThresholdPct,
        }),
      );
    }
  }

  if (
    latest !== null &&
    (daysSinceReading ?? 99) <= 7 &&
    autonomyKm !== null &&
    autonomyKm < 100
  ) {
    alerts.push(
      alertFor(
        'LOW_AUTONOMY',
        autonomyKm < 50 ? 'danger' : 'warning',
        latest.readOn,
        {
          autonomyKm,
          gaugePercent: latest.gaugePercent,
        },
      ),
    );
  }

  if (daysSinceReading !== null && daysSinceReading > 1) {
    alerts.push(
      alertFor('MISSING_READING', 'warning', latest?.readOn ?? null, {
        days: daysSinceReading,
      }),
    );
  }

  for (const fill of periodFills) {
    if (
      params.tankCapacityL !== null &&
      params.tankCapacityL > 0 &&
      fill.liters > params.tankCapacityL * 1.05
    ) {
      alerts.push(
        alertFor('LITERS_OVER_TANK', 'danger', fillDate(fill), {
          liters: round(fill.liters, 3),
          tankCapacityL: params.tankCapacityL,
        }),
      );
    }
  }

  for (let index = 1; index < readings.length; index += 1) {
    const previous = readings[index - 1];
    const current = readings[index];
    if (current.odometerKm < previous.odometerKm) {
      alerts.push(
        alertFor('ODOMETER_REGRESSION', 'danger', current.readOn, {
          odometerKm: current.odometerKm,
        }),
      );
    }
    const previousLiters = readingLiters(previous, params);
    const currentLiters = readingLiters(current, params);
    if (previousLiters === null || currentLiters === null) continue;
    const capacity = params.tankCapacityL;
    const jump = currentLiters - previousLiters;
    const threshold = Math.max(3, (capacity ?? 0) * 0.12);
    if (
      jump >= threshold &&
      current.gaugePercent - previous.gaugePercent >= 10 &&
      fillsBetween(fills, previous.readOn, current.readOn).length === 0
    ) {
      alerts.push(
        alertFor('UNLOGGED_FILL', 'warning', current.readOn, {
          liters: round(jump, 3),
          gaugePercent: current.gaugePercent,
        }),
      );
    }
  }

  if (params.tankCapacityL !== null && params.tankCapacityL > 0) {
    for (const fill of periodFills) {
      if (fill.fillType !== 'FULL') continue;
      const before = [...readings]
        .reverse()
        .find((reading) => reading.readOn <= fillDate(fill));
      if (!before) continue;
      const beforeLiters = readingLiters(before, params);
      if (beforeLiters === null) continue;
      if (beforeLiters + fill.liters > params.tankCapacityL * 1.15) {
        alerts.push(
          alertFor('GAUGE_MISMATCH', 'warning', fillDate(fill), {
            liters: round(beforeLiters + fill.liters, 3),
            tankCapacityL: params.tankCapacityL,
          }),
        );
      }
    }
  }

  const seen = new Set<string>();
  const uniqueAlerts = alerts
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
    .filter((alert) => {
      const key = `${alert.code}:${alert.date ?? ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 12);

  return {
    available: readings.length >= 2,
    reliable,
    from,
    to,
    reference: { ...reference, thresholdPct: params.alertThresholdPct },
    latest: {
      readOn: latest?.readOn ?? null,
      odometerKm: latest?.odometerKm ?? null,
      gaugePercent: latest?.gaugePercent ?? null,
      litersInTank: latestLiters,
      autonomyKm,
      daysSinceReading,
    },
    kpis: {
      consumptionL100,
      variancePct:
        consumptionL100 !== null && reference.totalL100 !== null
          ? round(
              ((consumptionL100 - reference.totalL100) / reference.totalL100) *
                100,
              1,
            )
          : null,
      distanceKm,
      litersConsumed: window?.litersConsumed ?? 0,
      litersPurchased: round(litersPurchased, 3),
      amountTnd: round(amountTnd, 3),
      costPer100Km:
        window !== null &&
        window.distanceKm >= FUEL_MIN_KPI_DISTANCE_KM &&
        window.amountTnd > 0
          ? round((window.amountTnd / window.distanceKm) * 100, 2)
          : null,
      pricePerLiter:
        litersPurchased > 0 ? round(amountTnd / litersPurchased, 3) : null,
      fills: periodFills.length,
      fullFills,
      partialFills,
    },
    window,
    series,
    months,
    fills: fillPoints.reverse(),
    alerts: uniqueAlerts,
  };
}

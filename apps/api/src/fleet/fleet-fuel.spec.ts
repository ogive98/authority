import {
  FUEL_MIN_ALERT_DISTANCE_KM,
  computeFuelStats,
  estimateLitersFromGauge,
  normalizeCalibration,
  readingLiters,
  type FuelStats,
  type FuelVehicleParams,
} from './fleet-fuel';

function params(overrides: Partial<FuelVehicleParams> = {}): FuelVehicleParams {
  return {
    tankCapacityL: 60,
    consumptionRefL100: 10,
    gaugeCalibration: null,
    reeferConsumptionLh: null,
    reeferHoursPerDay: null,
    alertThresholdPct: 20,
    ...overrides,
  };
}

function baseArgs(overrides: {
  params?: FuelVehicleParams;
  readings?: {
    readOn: string;
    odometerKm: number;
    gaugePercent: number;
    litersInTank?: number | null;
  }[];
  fills?: {
    occurredAt: string;
    liters: number;
    amountTnd?: number | null;
    odometerKm?: number | null;
    fillType?: 'FULL' | 'PARTIAL' | null;
  }[];
  from?: string;
  to?: string;
  today?: string;
}) {
  return {
    params: overrides.params ?? params(),
    readings: (overrides.readings ?? []).map((reading) => ({
      litersInTank: reading.litersInTank ?? null,
      ...reading,
    })),
    fills: (overrides.fills ?? []).map((fill) => ({
      amountTnd: fill.amountTnd ?? null,
      odometerKm: fill.odometerKm ?? null,
      fillType: fill.fillType ?? 'FULL',
      ...fill,
    })),
    from: overrides.from ?? '2026-10-01',
    to: overrides.to ?? '2026-10-31',
    today: overrides.today ?? '2026-10-11',
  };
}

function codes(stats: FuelStats): string[] {
  return stats.alerts.map((alert) => alert.code);
}

describe('fleet fuel engine — gauge conversion', () => {
  it('interpolates linearly between empty and tank capacity', () => {
    expect(estimateLitersFromGauge(50, params())).toBe(30);
    expect(estimateLitersFromGauge(0, params())).toBe(0);
    expect(estimateLitersFromGauge(100, params())).toBe(60);
    expect(estimateLitersFromGauge(25, params())).toBe(15);
  });

  it('honours calibration points over the default line', () => {
    const calibrated = params({
      gaugeCalibration: [
        { percent: 50, liters: 36 },
        { percent: 10, liters: 4 },
      ],
    });
    expect(estimateLitersFromGauge(50, calibrated)).toBe(36);
    expect(estimateLitersFromGauge(30, calibrated)).toBe(20);
    expect(estimateLitersFromGauge(10, calibrated)).toBe(4);
  });

  it('returns null without capacity or calibration', () => {
    expect(
      estimateLitersFromGauge(50, params({ tankCapacityL: null })),
    ).toBeNull();
  });

  it('clamps to 105% of the tank and prefers explicit liters', () => {
    const calibrated = params({
      gaugeCalibration: [{ percent: 100, liters: 90 }],
    });
    expect(estimateLitersFromGauge(100, calibrated)).toBe(63);
    expect(
      readingLiters(
        {
          readOn: '2026-10-01',
          odometerKm: 1000,
          gaugePercent: 10,
          litersInTank: 42,
        },
        params(),
      ),
    ).toBe(42);
    expect(
      readingLiters(
        {
          readOn: '2026-10-01',
          odometerKm: 1000,
          gaugePercent: 10,
          litersInTank: 99,
        },
        params(),
      ),
    ).toBe(63);
  });

  it('normalizes calibration payloads', () => {
    expect(
      normalizeCalibration([
        { percent: 80, liters: 50 },
        { percent: '20', liters: '8' },
        { percent: 20, liters: 9 },
        { percent: 150, liters: 3 },
        { percent: 40, liters: -1 },
        'oops',
      ]),
    ).toStrictEqual([
      { percent: 20, liters: 9 },
      { percent: 80, liters: 50 },
    ]);
    expect(normalizeCalibration(null)).toBeNull();
    expect(normalizeCalibration([])).toBeNull();
  });
});

describe('fleet fuel engine — consumption window', () => {
  const readings = [
    { readOn: '2026-10-01', odometerKm: 1000, gaugePercent: 100 },
    { readOn: '2026-10-11', odometerKm: 1400, gaugePercent: 50 },
  ];

  it('computes consumption from gauge delta plus fills inside the window', () => {
    const stats = computeFuelStats(
      baseArgs({
        readings,
        fills: [
          {
            occurredAt: '2026-10-05T08:00:00.000Z',
            liters: 40,
            amountTnd: 90,
            odometerKm: 1200,
          },
        ],
      }),
    );

    expect(stats.available).toBe(true);
    expect(stats.reliable).toBe(true);
    expect(stats.window).toMatchObject({
      distanceKm: 400,
      days: 10,
      litersAdded: 40,
      litersConsumed: 70,
      consumptionL100: 17.5,
    });
    expect(stats.kpis).toMatchObject({
      consumptionL100: 17.5,
      variancePct: 75,
      distanceKm: 400,
      litersConsumed: 70,
      litersPurchased: 40,
      amountTnd: 90,
      costPer100Km: 22.5,
      pricePerLiter: 2.25,
      fills: 1,
      fullFills: 1,
      partialFills: 0,
    });
    expect(stats.latest).toMatchObject({
      readOn: '2026-10-11',
      odometerKm: 1400,
      gaugePercent: 50,
      litersInTank: 30,
      autonomyKm: 171,
      daysSinceReading: 0,
    });
    expect(codes(stats)).toContain('OVER_CONSUMPTION');
    expect(
      stats.alerts.find((alert) => alert.code === 'OVER_CONSUMPTION'),
    ).toMatchObject({
      tone: 'warning',
      actualL100: 17.5,
      referenceL100: 10,
      thresholdPct: 20,
      date: '2026-10-11',
    });
  });

  it('excludes fills made on the end day because the gauge already reflects them', () => {
    const stats = computeFuelStats(
      baseArgs({
        readings,
        fills: [
          {
            occurredAt: '2026-10-11T07:00:00.000Z',
            liters: 40,
            amountTnd: 90,
          },
        ],
      }),
    );

    expect(stats.window).toMatchObject({
      litersAdded: 0,
      litersConsumed: 30,
      consumptionL100: 7.5,
    });
    expect(stats.kpis.consumptionL100).toBe(7.5);
    expect(stats.kpis.variancePct).toBe(-25);
    expect(stats.kpis.litersPurchased).toBe(40);
    expect(codes(stats)).not.toContain('OVER_CONSUMPTION');
  });

  it('adds reefer consumption to the manufacturer reference', () => {
    const stats = computeFuelStats(
      baseArgs({
        params: params({
          reeferConsumptionLh: 0.5,
          reeferHoursPerDay: 4,
        }),
        readings,
      }),
    );

    expect(stats.reference).toMatchObject({
      baseL100: 10,
      reeferL100: 5,
      totalL100: 15,
    });
    expect(stats.kpis.consumptionL100).toBe(7.5);
    expect(stats.kpis.variancePct).toBe(-50);
    expect(stats.reference.thresholdPct).toBe(20);
  });

  it('ignores reefer when daily distance is too low to amortize it', () => {
    const stats = computeFuelStats(
      baseArgs({
        params: params({
          reeferConsumptionLh: 0.5,
          reeferHoursPerDay: 8,
        }),
        readings: [
          { readOn: '2026-10-01', odometerKm: 1000, gaugePercent: 100 },
          { readOn: '2026-10-11', odometerKm: 1010, gaugePercent: 50 },
        ],
      }),
    );

    expect(stats.reference.reeferL100).toBeNull();
    expect(stats.reference.totalL100).toBe(10);
  });

  it('builds a rolling series and monthly buckets', () => {
    const stats = computeFuelStats(
      baseArgs({
        readings: [
          { readOn: '2026-09-28', odometerKm: 900, gaugePercent: 100 },
          { readOn: '2026-10-01', odometerKm: 1100, gaugePercent: 60 },
          { readOn: '2026-10-05', odometerKm: 1300, gaugePercent: 40 },
          { readOn: '2026-10-09', odometerKm: 1500, gaugePercent: 20 },
        ],
        fills: [
          {
            occurredAt: '2026-10-03T08:00:00.000Z',
            liters: 30,
            amountTnd: 66,
          },
        ],
        from: '2026-09-01',
        to: '2026-10-31',
        today: '2026-10-09',
      }),
    );

    expect(stats.series.map((point) => point.date)).toStrictEqual([
      '2026-09-28',
      '2026-10-01',
      '2026-10-05',
      '2026-10-09',
    ]);
    expect(stats.series[0].consumptionL100).toBeNull();
    expect(stats.series[1].consumptionL100).toBe(12);
    expect(stats.series[2].consumptionL100).toBe(16.5);
    expect(stats.series[3].consumptionL100).toBe(13);
    expect(stats.months.map((month) => month.month)).toStrictEqual(['2026-10']);
    expect(stats.months[0]).toMatchObject({
      liters: 30,
      amountTnd: 66,
      distanceKm: 400,
      consumptionL100: 13.5,
    });
  });

  it('marks the KPI as unreliable under the minimum distance', () => {
    const stats = computeFuelStats(
      baseArgs({
        readings: [
          { readOn: '2026-10-01', odometerKm: 1000, gaugePercent: 100 },
          { readOn: '2026-10-02', odometerKm: 1020, gaugePercent: 90 },
        ],
        today: '2026-10-02',
      }),
    );

    expect(stats.kpis.distanceKm).toBe(20);
    expect(stats.kpis.consumptionL100).toBeNull();
    expect(stats.window?.consumptionL100).toBe(30);
    expect(stats.reliable).toBe(false);
    expect(stats.available).toBe(true);
  });
});

describe('fleet fuel engine — alerts', () => {
  it('flags a fill volume above the tank capacity', () => {
    const stats = computeFuelStats(
      baseArgs({
        readings: [
          { readOn: '2026-10-01', odometerKm: 1000, gaugePercent: 10 },
        ],
        fills: [
          {
            occurredAt: '2026-10-02T08:00:00.000Z',
            liters: 70,
            amountTnd: 150,
          },
        ],
        today: '2026-10-02',
      }),
    );

    expect(codes(stats)).toContain('LITERS_OVER_TANK');
  });

  it('flags a probable unlogged fill on a gauge jump', () => {
    const stats = computeFuelStats(
      baseArgs({
        readings: [
          { readOn: '2026-10-01', odometerKm: 1000, gaugePercent: 40 },
          { readOn: '2026-10-02', odometerKm: 1050, gaugePercent: 80 },
        ],
        today: '2026-10-02',
      }),
    );

    expect(codes(stats)).toContain('UNLOGGED_FILL');
    expect(
      stats.alerts.find((alert) => alert.code === 'UNLOGGED_FILL'),
    ).toMatchObject({ tone: 'warning', liters: 24, gaugePercent: 80 });
  });

  it('does not flag an unlogged fill when a fill is recorded the same day', () => {
    const stats = computeFuelStats(
      baseArgs({
        readings: [
          { readOn: '2026-10-01', odometerKm: 1000, gaugePercent: 40 },
          { readOn: '2026-10-02', odometerKm: 1050, gaugePercent: 80 },
        ],
        fills: [
          {
            occurredAt: '2026-10-01T18:00:00.000Z',
            liters: 24,
            amountTnd: 54,
          },
        ],
        today: '2026-10-02',
      }),
    );

    expect(codes(stats)).not.toContain('UNLOGGED_FILL');
  });

  it('flags an odometer regression', () => {
    const stats = computeFuelStats(
      baseArgs({
        readings: [
          { readOn: '2026-10-01', odometerKm: 1000, gaugePercent: 80 },
          { readOn: '2026-10-02', odometerKm: 900, gaugePercent: 70 },
        ],
        today: '2026-10-02',
      }),
    );

    expect(codes(stats)).toContain('ODOMETER_REGRESSION');
  });

  it('flags a low autonomy as warning then danger', () => {
    const warning = computeFuelStats(
      baseArgs({
        readings: [
          { readOn: '2026-10-10', odometerKm: 1000, gaugePercent: 10 },
        ],
        today: '2026-10-10',
      }),
    );
    expect(
      warning.alerts.find((alert) => alert.code === 'LOW_AUTONOMY'),
    ).toMatchObject({ tone: 'warning', autonomyKm: 60 });

    const danger = computeFuelStats(
      baseArgs({
        readings: [{ readOn: '2026-10-10', odometerKm: 1000, gaugePercent: 5 }],
        today: '2026-10-10',
      }),
    );
    expect(
      danger.alerts.find((alert) => alert.code === 'LOW_AUTONOMY'),
    ).toMatchObject({ tone: 'danger', autonomyKm: 30 });
  });

  it('flags a missing reading after one day', () => {
    const stats = computeFuelStats(
      baseArgs({
        readings: [
          { readOn: '2026-10-05', odometerKm: 1000, gaugePercent: 80 },
        ],
        today: '2026-10-09',
      }),
    );

    expect(
      stats.alerts.find((alert) => alert.code === 'MISSING_READING'),
    ).toMatchObject({ days: 4 });
  });

  it('flags a missing tank capacity when no calibration exists', () => {
    const stats = computeFuelStats(
      baseArgs({
        params: params({ tankCapacityL: null, consumptionRefL100: null }),
        readings: [
          { readOn: '2026-10-10', odometerKm: 1000, gaugePercent: 50 },
        ],
        today: '2026-10-10',
      }),
    );

    expect(codes(stats)).toContain('MISSING_TANK_CAPACITY');
    expect(stats.latest.litersInTank).toBeNull();
  });

  it('deduplicates and caps the alert list', () => {
    const readings = Array.from({ length: 20 }, (_, index) => ({
      readOn: `2026-10-${String(index + 1).padStart(2, '0')}`,
      odometerKm: 1000 - index * 10,
      gaugePercent: 90,
    }));
    const stats = computeFuelStats(baseArgs({ readings, today: '2026-10-31' }));

    expect(stats.alerts.length).toBeLessThanOrEqual(12);
    const keys = stats.alerts.map((alert) => `${alert.code}:${alert.date}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('reports over-consumption only beyond the alert distance', () => {
    const stats = computeFuelStats(
      baseArgs({
        readings: [
          { readOn: '2026-10-01', odometerKm: 1000, gaugePercent: 100 },
          {
            readOn: '2026-10-02',
            odometerKm: 1000 + FUEL_MIN_ALERT_DISTANCE_KM - 1,
            gaugePercent: 30,
          },
        ],
        today: '2026-10-02',
      }),
    );

    expect(stats.kpis.consumptionL100).not.toBeNull();
    expect(codes(stats)).not.toContain('OVER_CONSUMPTION');
  });
});

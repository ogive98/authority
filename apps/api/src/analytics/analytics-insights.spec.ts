import {
  attachSeriesInsights,
  seriesInsights,
} from './analytics-insights';
import { AnalyticsService } from './analytics.service';

describe('analytics-insights (additive series insights)', () => {
  it('detects peak, trough and zones on a series', () => {
    const points = [
      { bucket: '2026-01-01', value: 10 },
      { bucket: '2026-01-02', value: 12 },
      { bucket: '2026-01-03', value: 60 },
      { bucket: '2026-01-04', value: 70 },
      { bucket: '2026-01-05', value: 8 },
      { bucket: '2026-01-06', value: 6 },
      { bucket: '2026-01-07', value: 20 },
    ];
    const insights = seriesInsights(points);
    expect(insights.points).toBe(7);
    expect(insights.peak).toMatchObject({
      bucket: '2026-01-04',
      value: 70,
      index: 3,
    });
    expect(insights.trough).toMatchObject({
      bucket: '2026-01-06',
      value: 6,
      index: 5,
    });
    const peakZone = insights.zones.find((zone) => zone.kind === 'peak');
    const troughZone = insights.zones.find((zone) => zone.kind === 'trough');
    expect(peakZone).toBeDefined();
    expect(troughZone).toBeDefined();
    expect(peakZone!.fromIndex).toBeLessThanOrEqual(3);
    expect(peakZone!.toIndex).toBeGreaterThanOrEqual(3);
    expect(troughZone!.fromIndex).toBeLessThanOrEqual(5);
    expect(troughZone!.toIndex).toBeGreaterThanOrEqual(5);
  });

  it('returns neutral insights for flat or empty series', () => {
    const flat = seriesInsights([
      { bucket: 'a', value: 5 },
      { bucket: 'b', value: 5 },
      { bucket: 'c', value: 5 },
    ]);
    expect(flat.zones).toEqual([]);
    expect(flat.trendPct).toBe(0);
    const empty = seriesInsights([]);
    expect(empty.points).toBe(0);
    expect(empty.peak).toBeNull();
    expect(empty.trendPct).toBeNull();
  });

  it('attaches insights without touching existing fields', () => {
    const payload = {
      available: true,
      series: [
        { bucket: '2026-01-01', revenueTnd: 100, orders: 2 },
        { bucket: '2026-01-02', revenueTnd: 300, orders: 5 },
      ],
    };
    const enriched = attachSeriesInsights(payload, 'revenueTnd');
    expect(enriched.available).toBe(true);
    expect(enriched.series).toBe(payload.series);
    expect(enriched.insights?.peak?.bucket).toBe('2026-01-02');
    expect(enriched.insights?.total).toBe(400);
    expect(enriched.insights?.average).toBe(200);
  });

  it('leaves payloads without a series untouched', () => {
    const payload = { available: false };
    expect(attachSeriesInsights(payload as { series?: unknown }, 'x')).toBe(payload);
  });
});

describe('AnalyticsService.hr (additive endpoint)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';

  it('returns unavailable slice when HR module is OFF', async () => {
    const modules = { isEnabled: jest.fn().mockResolvedValue(false) };
    const service = new AnalyticsService(
      {} as never,
      modules as never,
    );
    const result = await service.hr(companyId, { granularity: 'month' });
    expect(result.available).toBe(false);
    expect(result.series).toEqual([]);
    expect(result.note).toContain('RH');
  });

  it('aggregates headcount, bulletins and absences when HR module is ON', async () => {
    const modules = {
      isEnabled: jest.fn(async (_c: string, key: string) => key === 'hr'),
    };
    const prisma = {
      hrEmployee: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'e1', department: 'Production', status: 'ACTIVE' },
          { id: 'e2', department: 'Production', status: 'ACTIVE' },
          { id: 'e3', department: null, status: 'LEFT' },
        ]),
      },
      hrBulletin: {
        findMany: jest.fn().mockResolvedValue([
          {
            employeeId: 'e1',
            periodYm: '2026-01',
            wageBase: 1000,
            netPay: 800,
            netPaid: 780,
            cnssEmployeeAmount: 90,
            cnssEmployerAmount: 150,
            irppMonthly: 30,
            advanceDeduction: 20,
          },
        ]),
      },
      attAbsence: {
        findMany: jest.fn().mockResolvedValue([
          {
            employeeId: 'e2',
            type: 'PAID',
            startDate: new Date('2026-01-05T00:00:00.000Z'),
            endDate: new Date('2026-01-06T00:00:00.000Z'),
          },
        ]),
      },
    };
    const service = new AnalyticsService(prisma as never, modules as never);
    const result = await service.hr(companyId, {
      from: '2026-01-01',
      to: '2026-01-31',
      granularity: 'month',
    });
    expect(result.available).toBe(true);
    expect(result.kpis.headcount).toBe(2);
    expect(result.kpis.departments).toBe(1);
    expect(result.kpis.bulletins).toBe(1);
    expect(result.kpis.payrollNetTnd).toBe(780);
    expect(result.kpis.payrollGrossTnd).toBe(1000);
    expect(result.kpis.absences).toBe(1);
    expect(result.kpis.absenceDays).toBe(2);
    expect(result.series).toHaveLength(1);
    expect(result.series[0]).toMatchObject({
      bucket: '2026-01-01',
      netPayTnd: 780,
      bulletins: 1,
      absenceDays: 2,
    });
    expect(result.byDepartment[0]).toMatchObject({
      department: 'Production',
      headcount: 2,
      netPayTnd: 780,
    });
  });
});

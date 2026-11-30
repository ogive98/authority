import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { IamLifecycleStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SuperAdminSessionGuard } from './super-admin-session.guard';

type DayRow = { day: string; count: bigint };
type MonthRow = { month: string; count: bigint; total: bigint | null };
type ActionRow = { action: string; count: bigint };

interface DayPoint {
  day: string;
  count: number;
}

function fillDays(
  rows: Array<{ day: string; count: number }>,
  days: number,
): DayPoint[] {
  const byDay = new Map(rows.map((r) => [r.day, r.count]));
  const out: DayPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(Date.now() - i * 86_400_000)
      .toISOString()
      .slice(0, 10);
    out.push({ day, count: byDay.get(day) ?? 0 });
  }
  return out;
}

@Controller('api/super-admin/v1/metrics')
@UseGuards(SuperAdminSessionGuard)
export class SuperAdminMetricsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async overview(@Query('days') daysRaw?: string) {
    const days = Math.min(60, Math.max(7, Number(daysRaw) || 14));
    const since = new Date(Date.now() - (days - 1) * 86_400_000);
    since.setHours(0, 0, 0, 0);
    const monthsBack = new Date();
    monthsBack.setUTCDate(1);
    monthsBack.setUTCHours(0, 0, 0, 0);
    monthsBack.setUTCMonth(monthsBack.getUTCMonth() - 5);

    const [
      auditByDayRows,
      auditTotalRows,
      topActionsRows,
      sessionsByDayRows,
      sessionsActiveGroup,
      jobsByDayRows,
      jobsFailedByDayRows,
      jobsByStatusGroup,
      dlqByDayRows,
      dlqTotal,
      keysByStatusGroup,
      revenueByMonthRows,
      companiesGroup,
      usersCount,
      sitesCount,
    ] = await Promise.all([
      this.prisma.$queryRaw<DayRow[]>`
        SELECT to_char(date_trunc('day', occurred_at), 'YYYY-MM-DD') AS day,
               COUNT(*)::bigint AS count
        FROM aud_event
        WHERE occurred_at >= ${since}
        GROUP BY 1
        ORDER BY 1`,
      this.prisma.audEvent.count({ where: { occurredAt: { gte: since } } }),
      this.prisma.$queryRaw<ActionRow[]>`
        SELECT action, COUNT(*)::bigint AS count
        FROM aud_event
        WHERE occurred_at >= ${since}
        GROUP BY action
        ORDER BY count DESC
        LIMIT 8`,
      this.prisma.$queryRaw<DayRow[]>`
        SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
               COUNT(*)::bigint AS count
        FROM iam_session
        WHERE created_at >= ${since}
        GROUP BY 1
        ORDER BY 1`,
      this.prisma.iamSession.groupBy({
        by: ['realm'],
        where: {
          status: IamLifecycleStatus.ACTIVE,
          expiresAt: { gt: new Date() },
        },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<DayRow[]>`
        SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
               COUNT(*)::bigint AS count
        FROM thunder_job
        WHERE created_at >= ${since}
        GROUP BY 1
        ORDER BY 1`,
      this.prisma.$queryRaw<DayRow[]>`
        SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
               COUNT(*)::bigint AS count
        FROM thunder_job
        WHERE created_at >= ${since} AND status = 'FAILED'
        GROUP BY 1
        ORDER BY 1`,
      this.prisma.thunderJob.groupBy({
        by: ['status'],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<DayRow[]>`
        SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
               COUNT(*)::bigint AS count
        FROM thunder_dlq
        WHERE created_at >= ${since}
        GROUP BY 1
        ORDER BY 1`,
      this.prisma.thunderDlqEntry.count(),
      this.prisma.licIssuedKey.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<MonthRow[]>`
        SELECT to_char(date_trunc('month', sold_at), 'YYYY-MM') AS month,
               COUNT(*)::bigint AS count,
               COALESCE(SUM(price_cents), 0)::bigint AS total
        FROM lic_issued_key
        WHERE sold_at IS NOT NULL AND status <> 'REVOKED' AND sold_at >= ${monthsBack}
        GROUP BY 1
        ORDER BY 1`,
      this.prisma.orgCompany.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.iamUser.count({ where: { deletedAt: null } }),
      this.prisma.orgSite.count({ where: { deletedAt: null } }),
    ]);

    const toCounts = (rows: DayRow[]) =>
      rows.map((r) => ({ day: r.day, count: Number(r.count) }));

    const jobsByStatus: Record<string, number> = {};
    for (const row of jobsByStatusGroup) {
      jobsByStatus[row.status] = row._count._all;
    }
    const sessionsByRealm: Record<string, number> = {};
    for (const row of sessionsActiveGroup) {
      sessionsByRealm[row.realm] = row._count._all;
    }
    const companiesByStatus: Record<string, number> = {};
    for (const row of companiesGroup) {
      companiesByStatus[row.status] = row._count._all;
    }
    const keysByStatus: Record<string, number> = {};
    for (const row of keysByStatusGroup) {
      keysByStatus[row.status] = row._count._all;
    }

    const months: Array<{
      month: string;
      count: number;
      revenueCents: number;
    }> = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date();
      d.setUTCDate(1);
      d.setUTCHours(0, 0, 0, 0);
      d.setUTCMonth(d.getUTCMonth() - i);
      const key = d.toISOString().slice(0, 7);
      const found = revenueByMonthRows.find((r) => r.month === key);
      months.push({
        month: key,
        count: found ? Number(found.count) : 0,
        revenueCents: found ? Number(found.total ?? 0) : 0,
      });
    }

    return {
      asOf: new Date().toISOString(),
      days,
      audit: {
        total: auditTotalRows,
        byDay: fillDays(toCounts(auditByDayRows), days),
        topActions: topActionsRows.map((r) => ({
          action: r.action,
          count: Number(r.count),
        })),
      },
      sessions: {
        createdByDay: fillDays(toCounts(sessionsByDayRows), days),
        activeByRealm: sessionsByRealm,
      },
      jobs: {
        createdByDay: fillDays(toCounts(jobsByDayRows), days),
        failedByDay: fillDays(toCounts(jobsFailedByDayRows), days),
        byStatus: jobsByStatus,
        dlqByDay: fillDays(toCounts(dlqByDayRows), days),
        dlqTotal,
      },
      keys: {
        byStatus: keysByStatus,
        revenueByMonth: months,
      },
      instance: {
        companiesByStatus,
        users: usersCount,
        sites: sitesCount,
      },
    };
  }
}

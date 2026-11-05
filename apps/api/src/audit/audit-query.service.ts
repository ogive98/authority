import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuditQueryDto } from './audit.dto';

export type AuditEventView = {
  id: string;
  occurredAt: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  actorUserId: string | null;
  actorName: string | null;
  siteId: string | null;
  ip: string | null;
  device: string | null;
  mode: string | null;
  correlationId: string | null;
};

export type AuditPage = {
  events: AuditEventView[];
  nextCursor: string | null;
};

const DEFAULT_TAKE = 50;
const MAX_EXPORT_ROWS = 5000;

function csvCell(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  return /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

@Injectable()
export class AuditQueryService {
  constructor(private readonly prisma: PrismaService) {}

  private where(
    companyId: string,
    query: AuditQueryDto,
  ): Prisma.AudEventWhereInput {
    const where: Prisma.AudEventWhereInput = { companyId };
    if (query.action) where.action = { startsWith: query.action };
    if (query.entityType) where.entityType = query.entityType;
    if (query.entityId) where.entityId = query.entityId;
    if (query.actorUserId) where.actorUserId = query.actorUserId;
    if (query.from || query.to) {
      where.occurredAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }
    return where;
  }

  async list(companyId: string, query: AuditQueryDto): Promise<AuditPage> {
    const take = query.take ?? DEFAULT_TAKE;
    const rows = await this.prisma.audEvent.findMany({
      where: this.where(companyId, query),
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    return {
      events: await this.withActors(page),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async exportCsv(companyId: string, query: AuditQueryDto): Promise<string> {
    const rows = await this.prisma.audEvent.findMany({
      where: this.where(companyId, query),
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: MAX_EXPORT_ROWS,
    });
    const events = await this.withActors(rows);
    const header = [
      'occurred_at',
      'action',
      'entity_type',
      'entity_id',
      'actor',
      'actor_id',
      'site_id',
      'ip',
      'device',
      'mode',
      'correlation_id',
    ];
    const lines = events.map((event) =>
      [
        event.occurredAt,
        event.action,
        event.entityType,
        event.entityId,
        event.actorName,
        event.actorUserId,
        event.siteId,
        event.ip,
        event.device,
        event.mode,
        event.correlationId,
      ]
        .map(csvCell)
        .join(';'),
    );
    // BOM keeps accented actor names readable in Excel.
    return `\uFEFF${header.join(';')}\r\n${lines.join('\r\n')}\r\n`;
  }

  private async withActors(
    rows: Array<{
      id: string;
      occurredAt: Date;
      action: string;
      entityType: string | null;
      entityId: string | null;
      actorUserId: string | null;
      siteId: string | null;
      ip: string | null;
      device: string | null;
      mode: string | null;
      correlationId: string | null;
    }>,
  ): Promise<AuditEventView[]> {
    const ids = [
      ...new Set(
        rows
          .map((row) => row.actorUserId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const users = ids.length
      ? await this.prisma.iamUser.findMany({
          where: { id: { in: ids } },
          select: { id: true, displayName: true },
        })
      : [];
    const names = new Map(users.map((user) => [user.id, user.displayName]));
    return rows.map((row) => ({
      id: row.id,
      occurredAt: row.occurredAt.toISOString(),
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      actorUserId: row.actorUserId,
      actorName: row.actorUserId ? (names.get(row.actorUserId) ?? null) : null,
      siteId: row.siteId,
      ip: row.ip,
      device: row.device,
      mode: row.mode,
      correlationId: row.correlationId,
    }));
  }
}

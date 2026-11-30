import {
  Controller,
  Get,
  NotFoundException,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import type { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { AUDIT_ACTIONS } from '../audit/audit.constants';
import type { AuthenticatedRequest } from '../identity/session.guard';
import { PrismaService } from '../prisma/prisma.service';
import { ShieldAuditIntegrityService } from '../shield/audit/audit-integrity.service';
import { SuperAdminSessionGuard } from './super-admin-session.guard';

const DEFAULT_TAKE = 50;
const MAX_EXPORT_ROWS = 5000;

class SaAuditQueryDto {
  @IsOptional()
  @IsUUID()
  companyId?: string;

  @IsOptional()
  @IsString()
  action?: string;

  @IsOptional()
  @IsString()
  entityType?: string;

  @IsOptional()
  @IsUUID()
  actorUserId?: string;

  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  take?: number;

  @IsOptional()
  @IsString()
  cursor?: string;
}

function whereOf(query: SaAuditQueryDto): Prisma.AudEventWhereInput {
  const where: Prisma.AudEventWhereInput = {};
  if (query.companyId) where.companyId = query.companyId;
  if (query.action) where.action = { startsWith: query.action };
  if (query.entityType) where.entityType = query.entityType;
  if (query.actorUserId) where.actorUserId = query.actorUserId;
  if (query.from || query.to) {
    where.occurredAt = {
      ...(query.from ? { gte: new Date(query.from) } : {}),
      ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
    };
  }
  return where;
}

function csvCell(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  return /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

@Controller('api/super-admin/v1/audit')
@UseGuards(SuperAdminSessionGuard)
export class SuperAdminAuditController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly integrity: ShieldAuditIntegrityService,
  ) {}

  @Get()
  async list(@Query() query: SaAuditQueryDto) {
    const take = query.take ?? DEFAULT_TAKE;
    const rows = await this.prisma.audEvent.findMany({
      where: whereOf(query),
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const events = await this.decorate(page);
    return {
      events,
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  @Get('export.csv')
  async export(
    @Req() req: AuthenticatedRequest,
    @Query() query: SaAuditQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const rows = await this.prisma.audEvent.findMany({
      where: whereOf(query),
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: MAX_EXPORT_ROWS,
    });
    const events = await this.decorate(rows);

    await this.prisma.$transaction(async (tx) => {
      await this.audit.append(tx, {
        companyId: query.companyId,
        actorUserId: req.user!.id,
        action: AUDIT_ACTIONS.superAdminAuditExport,
        entityType: 'aud_event',
        afterJson: {
          filters: {
            companyId: query.companyId ?? null,
            action: query.action ?? null,
            entityType: query.entityType ?? null,
            from: query.from ?? null,
            to: query.to ?? null,
          },
          rows: events.length,
        },
        ip: req.ip,
        device: req.headers['user-agent'],
      });
    });

    const header = [
      'occurred_at',
      'company',
      'action',
      'entity_type',
      'entity_id',
      'actor',
      'actor_id',
      'ip',
      'device',
      'mode',
      'correlation_id',
    ];
    const lines = events.map((event) =>
      [
        event.occurredAt,
        event.company.code,
        event.action,
        event.entityType,
        event.entityId,
        event.actorName,
        event.actorUserId,
        event.ip,
        event.device,
        event.mode,
        event.correlationId,
      ]
        .map(csvCell)
        .join(';'),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="audit-global-${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    return `\uFEFF${header.join(';')}\r\n${lines.join('\r\n')}\r\n`;
  }

  @Get('integrity')
  async verifyChain(@Query('companyId') companyId?: string) {
    if (!companyId) throw new NotFoundException('Company not found.');
    const company = await this.prisma.orgCompany.findUnique({
      where: { id: companyId },
      select: { id: true, code: true, legalName: true },
    });
    if (!company) throw new NotFoundException('Company not found.');
    const [status, report] = await Promise.all([
      this.integrity.chainStatus(companyId),
      this.integrity.verify(companyId),
    ]);
    return { company, status, report };
  }

  private async decorate(
    rows: Array<{
      id: string;
      companyId: string | null;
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
  ) {
    const userIds = [
      ...new Set(
        rows
          .map((r) => r.actorUserId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const companyIds = [
      ...new Set(
        rows.map((r) => r.companyId).filter((id): id is string => Boolean(id)),
      ),
    ];
    const [users, companies] = await Promise.all([
      userIds.length
        ? this.prisma.iamUser.findMany({
            where: { id: { in: userIds } },
            select: { id: true, displayName: true },
          })
        : Promise.resolve([]),
      companyIds.length
        ? this.prisma.orgCompany.findMany({
            where: { id: { in: companyIds } },
            select: { id: true, code: true, legalName: true },
          })
        : Promise.resolve([]),
    ]);
    const actorNames = new Map(users.map((u) => [u.id, u.displayName]));
    const companyById = new Map(companies.map((c) => [c.id, c]));
    return rows.map((row) => ({
      id: row.id,
      occurredAt: row.occurredAt.toISOString(),
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      actorUserId: row.actorUserId,
      actorName: row.actorUserId
        ? (actorNames.get(row.actorUserId) ?? null)
        : null,
      companyId: row.companyId,
      company: {
        code: row.companyId
          ? (companyById.get(row.companyId)?.code ?? '—')
          : '—',
        legalName: row.companyId
          ? (companyById.get(row.companyId)?.legalName ?? 'Inconnue')
          : 'Plateforme (global)',
      },
      siteId: row.siteId,
      ip: row.ip,
      device: row.device,
      mode: row.mode,
      correlationId: row.correlationId,
    }));
  }
}

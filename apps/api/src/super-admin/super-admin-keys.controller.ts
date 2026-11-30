import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import type { AuthenticatedRequest } from '../identity/session.guard';
import { signLicensePayload } from '../license/license-crypto';
import { findLicenseEdition } from '../license/license-editions';
import { PrismaService } from '../prisma/prisma.service';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { KeyActionDto, IssueLicenseKeyDto } from './super-admin-keys.dto';
import { SuperAdminSessionGuard } from './super-admin-session.guard';

type KeyState = 'ISSUED' | 'SOLD' | 'ACTIVE' | 'EXPIRED' | 'REVOKED';

interface IssuedKeyRow {
  id: string;
  plan: string;
  payloadJson: unknown;
  signature: string;
  maxSites: number;
  maxUsers: number;
  expiresAt: Date;
  status: string;
  customerName: string;
  customerEmail: string | null;
  priceCents: number | null;
  currency: string;
  note: string | null;
  issuedByUserId: string;
  soldAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

function deriveState(
  row: IssuedKeyRow,
  activeSignature: string | null,
): KeyState {
  if (row.status === 'REVOKED') return 'REVOKED';
  if (row.expiresAt.getTime() <= Date.now()) return 'EXPIRED';
  if (activeSignature && activeSignature === row.signature) return 'ACTIVE';
  if (row.status === 'SOLD') return 'SOLD';
  return 'ISSUED';
}

function keyString(payload: unknown, signature: string): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `AUTH1.${encoded}.${signature}`;
}

function csvCell(value: string | number | null | undefined): string {
  const raw = value == null ? '' : String(value);
  return `"${raw.replace(/"/g, '""')}"`;
}

@Controller('api/super-admin/v1/keys')
@UseGuards(SuperAdminSessionGuard)
export class SuperAdminKeysController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: SuperAdminAuthService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list(@Query('state') state?: string) {
    const [rows, current, issuers] = await Promise.all([
      this.prisma.licIssuedKey.findMany({
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      this.prisma.licCurrent.findFirst({ orderBy: { updatedAt: 'desc' } }),
      this.prisma.iamUser.findMany({
        select: { id: true, displayName: true, email: true },
      }),
    ]);
    const activeSignature = current?.signature ?? null;
    const issuerById = new Map(issuers.map((u) => [u.id, u]));

    const items = (rows as IssuedKeyRow[]).map((row) => {
      const keyState = deriveState(row, activeSignature);
      const issuer = issuerById.get(row.issuedByUserId);
      return {
        id: row.id,
        plan: row.plan,
        editionLabel: findLicenseEdition(row.plan)?.label ?? row.plan,
        state: keyState,
        key: keyString(row.payloadJson, row.signature),
        payload: row.payloadJson,
        signature: row.signature,
        maxSites: row.maxSites,
        maxUsers: row.maxUsers,
        expiresAt: row.expiresAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
        soldAt: row.soldAt?.toISOString() ?? null,
        revokedAt: row.revokedAt?.toISOString() ?? null,
        customerName: row.customerName,
        customerEmail: row.customerEmail,
        priceCents: row.priceCents,
        currency: row.currency,
        note: row.note,
        issuedBy: issuer ? { id: issuer.id, name: issuer.displayName } : null,
      };
    });

    const filtered =
      state && state !== 'all'
        ? items.filter((item) => item.state === state.toUpperCase())
        : items;

    const counts = { issued: 0, sold: 0, active: 0, expired: 0, revoked: 0 };
    let revenueCents = 0;
    for (const item of items) {
      if (item.state === 'ISSUED') counts.issued += 1;
      else if (item.state === 'SOLD') counts.sold += 1;
      else if (item.state === 'ACTIVE') counts.active += 1;
      else if (item.state === 'EXPIRED') counts.expired += 1;
      else counts.revoked += 1;
      if (item.soldAt && item.state !== 'REVOKED' && item.priceCents != null) {
        revenueCents += item.priceCents;
      }
    }

    return {
      items: filtered,
      stats: {
        total: items.length,
        ...counts,
        revenueCents,
        currency: items.find((i) => i.currency)?.currency ?? 'TND',
      },
    };
  }

  @Post()
  @HttpCode(201)
  async issue(
    @Body() dto: IssueLicenseKeyDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);

    const edition = findLicenseEdition(dto.edition);
    if (!edition) throw new NotFoundException('Unknown licence edition.');

    const now = new Date();
    const durationDays = dto.durationDays ?? edition.durationDays;
    const payload = {
      plan: edition.id,
      maxSites: dto.maxSites ?? edition.maxSites,
      maxUsers: dto.maxUsers ?? edition.maxUsers,
      expiresAt: new Date(
        now.getTime() + durationDays * 86_400_000,
      ).toISOString(),
      issuedAt: now.toISOString(),
    };
    const signature = signLicensePayload(payload);

    const row = await this.prisma.licIssuedKey.create({
      data: {
        plan: edition.id,
        payloadJson: payload,
        signature,
        maxSites: payload.maxSites,
        maxUsers: payload.maxUsers,
        expiresAt: new Date(payload.expiresAt),
        status: 'ISSUED',
        customerName: dto.customerName,
        customerEmail: dto.customerEmail ?? null,
        priceCents: dto.priceCents ?? null,
        currency: (dto.currency ?? 'TND').toUpperCase(),
        note: dto.note ?? null,
        issuedByUserId: actorUserId,
      },
    });

    const companyId = await this.primaryCompanyId();
    if (companyId) {
      await this.prisma.$transaction((tx) =>
        this.audit.append(tx, {
          companyId,
          actorUserId,
          action: AUDIT_ACTIONS.superAdminLicenseKeyIssue,
          entityType: AUDIT_ENTITY_TYPES.licIssuedKey,
          entityId: row.id,
          afterJson: {
            plan: edition.id,
            maxSites: payload.maxSites,
            maxUsers: payload.maxUsers,
            expiresAt: payload.expiresAt,
            customerName: dto.customerName,
            priceCents: dto.priceCents ?? null,
          },
        }),
      );
    }

    return {
      item: {
        id: row.id,
        plan: row.plan,
        state: 'ISSUED' as KeyState,
        key: keyString(payload, signature),
        payload,
        signature,
        expiresAt: row.expiresAt.toISOString(),
        customerName: row.customerName,
        priceCents: row.priceCents,
        currency: row.currency,
      },
    };
  }

  @Post(':id/sold')
  @HttpCode(200)
  async markSold(
    @Param('id') id: string,
    @Body() dto: KeyActionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);

    const row = await this.prisma.licIssuedKey.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Key not found.');
    if (row.status === 'REVOKED') {
      throw new NotFoundException('Key has been revoked.');
    }

    const updated = await this.prisma.licIssuedKey.update({
      where: { id },
      data: { status: 'SOLD', soldAt: row.soldAt ?? new Date() },
    });

    const companyId = await this.primaryCompanyId();
    if (companyId) {
      await this.prisma.$transaction((tx) =>
        this.audit.append(tx, {
          companyId,
          actorUserId,
          action: AUDIT_ACTIONS.superAdminLicenseKeySold,
          entityType: AUDIT_ENTITY_TYPES.licIssuedKey,
          entityId: id,
          afterJson: {
            priceCents: updated.priceCents,
            currency: updated.currency,
          },
        }),
      );
    }

    return { ok: true, soldAt: updated.soldAt?.toISOString() ?? null };
  }

  @Post(':id/revoke')
  @HttpCode(200)
  async revoke(
    @Param('id') id: string,
    @Body() dto: KeyActionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);

    const row = await this.prisma.licIssuedKey.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Key not found.');

    const updated = await this.prisma.licIssuedKey.update({
      where: { id },
      data: { status: 'REVOKED', revokedAt: row.revokedAt ?? new Date() },
    });

    const companyId = await this.primaryCompanyId();
    if (companyId) {
      await this.prisma.$transaction((tx) =>
        this.audit.append(tx, {
          companyId,
          actorUserId,
          action: AUDIT_ACTIONS.superAdminLicenseKeyRevoke,
          entityType: AUDIT_ENTITY_TYPES.licIssuedKey,
          entityId: id,
          afterJson: { plan: updated.plan },
        }),
      );
    }

    return { ok: true, revokedAt: updated.revokedAt?.toISOString() ?? null };
  }

  @Get('export.csv')
  async exportCsv(@Res() res: Response) {
    const [rows, current] = await Promise.all([
      this.prisma.licIssuedKey.findMany({ orderBy: { createdAt: 'desc' } }),
      this.prisma.licCurrent.findFirst({ orderBy: { updatedAt: 'desc' } }),
    ]);
    const activeSignature = current?.signature ?? null;
    const header = [
      'cle',
      'edition',
      'etat',
      'client',
      'email',
      'prix',
      'devise',
      'emise_le',
      'vendue_le',
      'expire_le',
      'revoquee_le',
      'note',
    ].join(';');
    const lines = (rows as IssuedKeyRow[]).map((row) =>
      [
        csvCell(keyString(row.payloadJson, row.signature)),
        csvCell(row.plan),
        csvCell(deriveState(row, activeSignature)),
        csvCell(row.customerName),
        csvCell(row.customerEmail),
        csvCell(
          row.priceCents == null ? null : (row.priceCents / 100).toFixed(2),
        ),
        csvCell(row.currency),
        csvCell(row.createdAt.toISOString()),
        csvCell(row.soldAt?.toISOString() ?? null),
        csvCell(row.expiresAt.toISOString()),
        csvCell(row.revokedAt?.toISOString() ?? null),
        csvCell(row.note),
      ].join(';'),
    );
    const body = `\uFEFF${header}\n${lines.join('\n')}\n`;
    res
      .status(200)
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader(
        'Content-Disposition',
        `attachment; filename="authority-cles-${new Date().toISOString().slice(0, 10)}.csv"`,
      )
      .send(body);
  }

  private async primaryCompanyId(): Promise<string | null> {
    const company = await this.prisma.orgCompany.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return company?.id ?? null;
  }
}

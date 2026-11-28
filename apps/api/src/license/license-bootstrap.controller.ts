import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import { PrismaService } from '../prisma/prisma.service';
import { LicenseAnchorService } from './license-anchor.service';
import { parseLicenseKey } from './license-key';
import { LICENSE_ERROR_CODES, type LicensePayload } from './license.constants';
import { LicenseException } from './license.exception';
import { LicenseService } from './license.service';

export interface LicenseBootstrapState {
  configured: boolean;
  required: boolean;
  status: 'active' | 'grace' | 'expired' | 'invalid' | null;
  plan: string | null;
  source: string | null;
  editionLabel: string | null;
  expiresAt: string | null;
  daysLeft: number | null;
  limits: { maxSites: number; maxUsers: number } | null;
  usage: { sites: number; users: number };
  demoAvailable: boolean;
  clockAnomaly: boolean;
  enforced: boolean;
  serverTime: string;
}

/**
 * First-run licensing endpoints. Sessionless by design (the operator has no
 * account yet) but restricted to loopback callers.
 */
@Controller('api/v1/license/bootstrap')
export class LicenseBootstrapController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly license: LicenseService,
    private readonly anchors: LicenseAnchorService,
    private readonly audit: AuditService,
  ) {}

  @Get('state')
  async state(@Req() req: Request): Promise<LicenseBootstrapState> {
    assertLoopback(req);
    const snapshot = this.anchors.snapshot();
    if (!snapshot.clockAnomaly) {
      this.anchors.touch();
    }
    return this.buildState(snapshot);
  }

  @Post('demo')
  @HttpCode(200)
  async demo(@Req() req: Request): Promise<LicenseBootstrapState> {
    assertLoopback(req);
    const snapshot = this.anchors.snapshot();
    if (snapshot.clockAnomaly) {
      throw new HttpException(
        {
          code: LICENSE_ERROR_CODES.TAMPER,
          message:
            'System clock is earlier than the previous run; the demo cannot be started.',
        },
        HttpStatus.FORBIDDEN,
      );
    }
    if (snapshot.demoStartedAt) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.DEMO_ALREADY_USED,
        'The demo was already started on this machine.',
      );
    }
    const status = await this.license.activateDemo();
    this.anchors.recordDemoStart();
    const payload = await this.currentPayload();
    if (payload) {
      await this.auditActivation(
        AUDIT_ACTIONS.licenseBootstrapDemo,
        payload,
        'DEMO',
      );
    }
    return this.buildState(this.anchors.snapshot(), status.usage);
  }

  @Post('activate')
  @HttpCode(200)
  async activate(
    @Req() req: Request,
    @Body() body: { key?: unknown },
  ): Promise<LicenseBootstrapState> {
    assertLoopback(req);
    const raw = typeof body?.key === 'string' ? body.key : '';
    const parsed = parseLicenseKey(raw);
    if (!parsed) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.INVALID,
        'License key format is invalid.',
      );
    }
    await this.license.activate(parsed.payload, parsed.signature);
    this.anchors.touch();
    await this.auditActivation(
      AUDIT_ACTIONS.licenseBootstrapActivate,
      parsed.payload,
      'SIGNED',
    );
    return this.buildState(this.anchors.snapshot());
  }

  private async currentPayload(): Promise<LicensePayload | null> {
    const row = await this.prisma.licCurrent.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { payloadJson: true },
    });
    return row ? (row.payloadJson as unknown as LicensePayload) : null;
  }

  private async auditActivation(
    action: string,
    payload: LicensePayload,
    source: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.audit.append(tx, {
        action,
        entityType: AUDIT_ENTITY_TYPES.licCurrent,
        afterJson: {
          plan: payload.plan,
          source,
          maxSites: payload.maxSites,
          maxUsers: payload.maxUsers,
          issuedAt: payload.issuedAt,
          expiresAt: payload.expiresAt,
        },
      });
    });
  }

  private async buildState(
    snapshot = this.anchors.snapshot(),
    usage?: { sites: number; users: number },
  ): Promise<LicenseBootstrapState> {
    const overview = await this.license.getAdminOverview();
    const historyCount = await this.prisma.licHistory.count();
    const expiresMs = overview.expiresAt
      ? Date.parse(overview.expiresAt)
      : null;
    return {
      configured: overview.configured,
      required: !overview.configured,
      status: overview.status,
      plan: overview.plan,
      source: overview.source,
      editionLabel: overview.editionLabel,
      expiresAt: overview.expiresAt,
      daysLeft:
        expiresMs === null
          ? null
          : Math.max(0, Math.ceil((expiresMs - Date.now()) / 86_400_000)),
      limits: overview.limits,
      usage: usage ?? overview.usage,
      demoAvailable:
        !overview.configured &&
        historyCount === 0 &&
        !snapshot.demoStartedAt,
      clockAnomaly: snapshot.clockAnomaly,
      enforced: process.env.AUTHORITY_LICENSE_ENFORCE === '1',
      serverTime: new Date().toISOString(),
    };
  }
}

function assertLoopback(req: Request): void {
  const raw = req.socket?.remoteAddress ?? '';
  const address = raw.startsWith('::ffff:') ? raw.slice(7) : raw;
  if (address !== '127.0.0.1' && address !== '::1') {
    throw new HttpException(
      {
        code: 'LIC.FORBIDDEN',
        message: 'Licensing bootstrap is only available from this machine.',
      },
      HttpStatus.FORBIDDEN,
    );
  }
}
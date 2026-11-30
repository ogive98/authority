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
  UseGuards,
} from '@nestjs/common';
import { IamLifecycleStatus, IamSessionRealm } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import type { AuthenticatedRequest } from '../identity/session.guard';
import { PrismaService } from '../prisma/prisma.service';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { KeyActionDto } from './super-admin-keys.dto';
import { SuperAdminSessionGuard } from './super-admin-session.guard';

const REALM_LABELS: Record<IamSessionRealm, string> = {
  SUPER_ADMIN: 'Super Admin',
  BUSINESS: 'Personnel',
  CUSTOMER_PORTAL: 'Portail client',
  EMPLOYEE_PORTAL: 'Portail employé',
};

@Controller('api/super-admin/v1/access')
@UseGuards(SuperAdminSessionGuard)
export class SuperAdminAccessController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: SuperAdminAuthService,
    private readonly audit: AuditService,
  ) {}

  @Get('sessions')
  async sessions(
    @Query('realm') realm?: string,
    @Req() req?: AuthenticatedRequest,
  ) {
    const where: {
      status: IamLifecycleStatus;
      expiresAt: { gt: Date };
      realm?: IamSessionRealm;
    } = {
      status: IamLifecycleStatus.ACTIVE,
      expiresAt: { gt: new Date() },
    };
    if (realm && realm !== 'all') {
      if (!(realm in REALM_LABELS)) {
        throw new NotFoundException('Unknown session realm.');
      }
      where.realm = realm as IamSessionRealm;
    }

    const rows = await this.prisma.iamSession.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        user: {
          select: { id: true, email: true, displayName: true, status: true },
        },
      },
    });

    const currentId = req?.session?.id ?? null;
    const stats: Record<string, number> = { total: rows.length };
    for (const r of Object.keys(REALM_LABELS)) stats[r] = 0;
    const items = rows.map((row) => {
      stats[row.realm] = (stats[row.realm] ?? 0) + 1;
      return {
        id: row.id,
        realm: row.realm,
        realmLabel: REALM_LABELS[row.realm],
        isCurrent: row.id === currentId,
        ip: row.ip,
        userAgent: row.userAgent,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        user: row.user,
      };
    });

    return { items, stats };
  }

  @Post('sessions/:id/revoke')
  @HttpCode(200)
  async revokeSession(
    @Param('id') id: string,
    @Body() dto: KeyActionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);

    if (req.session?.id === id) {
      throw new NotFoundException('Cannot revoke the current session.');
    }

    const session = await this.prisma.iamSession.findUnique({ where: { id } });
    if (!session) throw new NotFoundException('Session not found.');

    if (session.status !== IamLifecycleStatus.REVOKED) {
      await this.prisma.iamSession.update({
        where: { id },
        data: { status: IamLifecycleStatus.REVOKED },
      });

      const companyId = await this.primaryCompanyId();
      if (companyId) {
        await this.prisma.$transaction((tx) =>
          this.audit.append(tx, {
            companyId,
            actorUserId,
            action: AUDIT_ACTIONS.superAdminSessionRevoke,
            entityType: AUDIT_ENTITY_TYPES.iamSession,
            entityId: id,
            afterJson: { realm: session.realm, sessionUserId: session.userId },
          }),
        );
      }
    }

    return { ok: true };
  }

  @Post('sessions/:realm/purge-expired')
  @HttpCode(200)
  async purgeExpired(
    @Param('realm') realm: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    if (!(realm in REALM_LABELS)) {
      throw new NotFoundException('Unknown session realm.');
    }
    const result = await this.prisma.iamSession.updateMany({
      where: {
        realm: realm as IamSessionRealm,
        status: IamLifecycleStatus.ACTIVE,
        expiresAt: { lte: new Date() },
      },
      data: { status: IamLifecycleStatus.REVOKED },
    });

    const companyId = await this.primaryCompanyId();
    if (companyId && result.count > 0) {
      await this.prisma.$transaction((tx) =>
        this.audit.append(tx, {
          companyId,
          actorUserId,
          action: AUDIT_ACTIONS.superAdminSessionRevoke,
          entityType: AUDIT_ENTITY_TYPES.iamSession,
          afterJson: { realm, purged: result.count },
        }),
      );
    }

    return { ok: true, purged: result.count };
  }

  private async primaryCompanyId(): Promise<string | null> {
    const company = await this.prisma.orgCompany.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return company?.id ?? null;
  }
}

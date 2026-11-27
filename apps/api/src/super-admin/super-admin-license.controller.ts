import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import type { AuthenticatedRequest } from '../identity/session.guard';
import { LicenseService } from '../license/license.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActivateLicenseDto,
  StartDemoLicenseDto,
} from './super-admin-accounts.dto';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { SuperAdminSessionGuard } from './super-admin-session.guard';

@Controller('api/super-admin/v1/license')
@UseGuards(SuperAdminSessionGuard)
export class SuperAdminLicenseController {
  constructor(
    private readonly license: LicenseService,
    private readonly auth: SuperAdminAuthService,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async overview() {
    return this.license.getAdminOverview();
  }

  @Get('history')
  async history() {
    return { items: await this.license.listHistory() };
  }

  @Post('demo')
  @HttpCode(200)
  async activateDemo(
    @Body() dto: StartDemoLicenseDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);
    const status = await this.license.activateDemo(dto.companyId);
    const companyId = await this.primaryCompanyId();
    await this.prisma.$transaction((tx) =>
      this.audit.append(tx, {
        companyId,
        actorUserId,
        action: AUDIT_ACTIONS.superAdminLicenseDemo,
        entityType: AUDIT_ENTITY_TYPES.licCurrent,
        afterJson: {
          plan: status.plan,
          source: status.source,
          expiresAt: status.expiresAt,
        },
      }),
    );
    return status;
  }

  @Post('activate')
  @HttpCode(200)
  async activate(
    @Body() dto: ActivateLicenseDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);
    const status = await this.license.activate(dto.payload, dto.signature);
    const companyId = await this.primaryCompanyId();
    await this.prisma.$transaction((tx) =>
      this.audit.append(tx, {
        companyId,
        actorUserId,
        action: AUDIT_ACTIONS.superAdminLicenseActivate,
        entityType: AUDIT_ENTITY_TYPES.licCurrent,
        afterJson: {
          plan: status.plan,
          source: status.source,
          maxSites: status.limits.maxSites,
          maxUsers: status.limits.maxUsers,
          expiresAt: status.expiresAt,
        },
      }),
    );
    return status;
  }

  private async primaryCompanyId(): Promise<string | undefined> {
    const company = await this.prisma.orgCompany.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return company?.id;
  }
}

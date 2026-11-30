import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { IamUser } from '@prisma/client';
import type { Request } from 'express';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import {
  PERMISSION_ERROR_CODES,
  PERMISSION_KEYS,
} from '../permissions/permission.constants';
import { PermissionService } from '../permissions/permission.service';
import { SettingsService } from './settings.service';
import { UpdateSettingDto } from './update-setting.dto';
import { UpsertExpertiseDto } from './upsert-expertise.dto';
import { ConfigurationPlanService } from './configuration-plan.service';
import {
  ConfigurationPlanDto,
  ConfigurationPlanRejectDto,
} from './configuration-plan.dto';
import { UpdatePortalSettingsDto } from './portal-settings.dto';

@Controller('api/v1/settings')
@UseGuards(SessionGuard, ModuleGuard)
@RequireModule('settings')
export class SettingsController {
  constructor(
    private readonly settingsService: SettingsService,
    private readonly permissionService: PermissionService,
    private readonly configurationPlanService: ConfigurationPlanService,
  ) {}

  @Get('effective')
  @UseGuards(TenancyGuard)
  async effective(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('documentType') documentType?: string,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsSelf,
      tenancy.companyId,
    );

    const roleCode = await this.settingsService.resolveRoleCode(
      user.id,
      tenancy.companyId,
    );

    return this.settingsService.getEffective({
      userId: user.id,
      companyId: tenancy.companyId,
      roleCode,
      siteId: tenancy.siteId,
      documentType: documentType?.trim() || undefined,
    });
  }

  /** D204 — Admin société (settings.company.write) peut écrire ROLE overrides. */
  @Get('capabilities')
  @UseGuards(TenancyGuard)
  async capabilities(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsSelf,
      tenancy.companyId,
    );
    const canWriteRole = await this.permissionService.evaluate(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      { companyId: tenancy.companyId },
    );
    return {
      canWriteRole,
      roles: ['admin', 'accountant', 'operator', 'employee'],
    };
  }

  /** Portails PWA — fonctionnalités client / employé (lecture admin). */
  @Get('portals')
  @UseGuards(TenancyGuard)
  async portalSettings(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );
    return this.settingsService.getPortalSettings(tenancy.companyId);
  }

  /** Portails PWA — fusion partielle, clés inconnues ignorées. */
  @Put('portals')
  @HttpCode(200)
  @UseGuards(TenancyGuard)
  async updatePortalSettings(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: UpdatePortalSettingsDto,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );
    return this.settingsService.updatePortalSettings(tenancy.companyId, {
      customer: dto.customer,
      employee: dto.employee,
    });
  }

  /** Legal expertise slots (FODEC / timbre / CNSS…) — Admin company write only (D112). */
  @Get('expertise')
  @UseGuards(TenancyGuard)
  async expertise(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );
    return this.settingsService.listExpertise(tenancy.companyId);
  }

  /** D150/D154 — SMTP test to current admin (Préférences → Envois). */
  @Post('mail-test')
  @HttpCode(200)
  @UseGuards(TenancyGuard)
  async mailTest(
    @CurrentUser() user: IamUser,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );
    return this.settingsService.sendSmtpTest({
      companyId: tenancy.companyId,
      actorUserId: user.id,
      actorEmail: user.email,
    });
  }

  /** Expert capture — requires lawRef + expertValidatedAt; never invents rates. */
  @Put('expertise/:slotKey')
  @HttpCode(200)
  @UseGuards(TenancyGuard)
  async upsertExpertise(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('slotKey') slotKey: string,
    @Body() dto: UpsertExpertiseDto,
    @Req() req: Request,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );

    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];

    return this.settingsService.upsertExpertise(
      tenancy.companyId,
      slotKey,
      dto,
      user.id,
      {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
        correlationId:
          typeof correlation === 'string' ? correlation : undefined,
      },
    );
  }

  /**
   * D297/D298 — Configuration Plan validate+simulate.
   * persist=true stores DRAFT when valid (approve/apply later).
   */
  @Post('configuration-plan')
  @HttpCode(200)
  @UseGuards(TenancyGuard)
  async createConfigurationPlan(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: ConfigurationPlanDto,
    @Req() req: Request,
  ) {
    const needsCompanyWrite =
      dto.persist === true ||
      dto.changes.some((change) => {
        const level = change.level ?? 'USER';
        return (
          level === 'COMPANY' ||
          level === 'ROLE' ||
          level === 'SITE' ||
          level === 'DOCUMENT'
        );
      });
    await this.assertPermission(
      user.id,
      needsCompanyWrite
        ? PERMISSION_KEYS.settingsCompanyWrite
        : PERMISSION_KEYS.settingsSelf,
      tenancy.companyId,
    );

    const roleCode = await this.settingsService.resolveRoleCode(
      user.id,
      tenancy.companyId,
    );

    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];

    return this.configurationPlanService.buildPlan({
      userId: user.id,
      companyId: tenancy.companyId,
      roleCode,
      siteId: tenancy.siteId,
      changes: dto.changes,
      reason: dto.reason,
      persist: dto.persist === true,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      correlationId: typeof correlation === 'string' ? correlation : undefined,
    });
  }

  @Get('configuration-plan')
  @UseGuards(TenancyGuard)
  async listConfigurationPlans(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );
    return {
      plans: await this.configurationPlanService.listPlans(tenancy.companyId),
    };
  }

  @Get('configuration-plan/:planId')
  @UseGuards(TenancyGuard)
  async getConfigurationPlan(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('planId') planId: string,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );
    return this.configurationPlanService.getPlan(tenancy.companyId, planId);
  }

  @Post('configuration-plan/:planId/approve')
  @HttpCode(200)
  @UseGuards(TenancyGuard)
  async approveConfigurationPlan(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('planId') planId: string,
    @Req() req: Request,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );
    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];
    return this.configurationPlanService.approve({
      companyId: tenancy.companyId,
      planId,
      actorUserId: user.id,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      correlationId: typeof correlation === 'string' ? correlation : undefined,
    });
  }

  @Post('configuration-plan/:planId/reject')
  @HttpCode(200)
  @UseGuards(TenancyGuard)
  async rejectConfigurationPlan(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('planId') planId: string,
    @Body() dto: ConfigurationPlanRejectDto,
    @Req() req: Request,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );
    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];
    return this.configurationPlanService.reject({
      companyId: tenancy.companyId,
      planId,
      actorUserId: user.id,
      reason: dto.reason,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      correlationId: typeof correlation === 'string' ? correlation : undefined,
    });
  }

  @Post('configuration-plan/:planId/apply')
  @HttpCode(200)
  @UseGuards(TenancyGuard)
  async applyConfigurationPlan(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('planId') planId: string,
    @Req() req: Request,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );
    const roleCode = await this.settingsService.resolveRoleCode(
      user.id,
      tenancy.companyId,
    );
    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];
    return this.configurationPlanService.apply({
      companyId: tenancy.companyId,
      planId,
      actorUserId: user.id,
      roleCode,
      siteId: tenancy.siteId,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      correlationId: typeof correlation === 'string' ? correlation : undefined,
    });
  }

  @Post('configuration-plan/:planId/rollback')
  @HttpCode(200)
  @UseGuards(TenancyGuard)
  async rollbackConfigurationPlan(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('planId') planId: string,
    @Req() req: Request,
  ) {
    await this.assertPermission(
      user.id,
      PERMISSION_KEYS.settingsCompanyWrite,
      tenancy.companyId,
    );
    const roleCode = await this.settingsService.resolveRoleCode(
      user.id,
      tenancy.companyId,
    );
    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];
    return this.configurationPlanService.rollback({
      companyId: tenancy.companyId,
      planId,
      actorUserId: user.id,
      roleCode,
      siteId: tenancy.siteId,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      correlationId: typeof correlation === 'string' ? correlation : undefined,
    });
  }

  @Put()
  @HttpCode(200)
  @UseGuards(TenancyGuard)
  async update(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: UpdateSettingDto,
    @Req() req: Request,
  ) {
    const level = dto.level ?? 'USER';
    const permissionKey =
      level === 'COMPANY' ||
      level === 'ROLE' ||
      level === 'SITE' ||
      level === 'DOCUMENT'
        ? PERMISSION_KEYS.settingsCompanyWrite
        : PERMISSION_KEYS.settingsSelf;

    await this.assertPermission(user.id, permissionKey, tenancy.companyId);

    const roleCode = await this.settingsService.resolveRoleCode(
      user.id,
      tenancy.companyId,
    );

    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];

    return this.settingsService.upsertValue({
      context: {
        userId: user.id,
        companyId: tenancy.companyId,
        roleCode,
        siteId: tenancy.siteId,
        documentType: dto.documentType,
      },
      key: dto.key,
      value: dto.value,
      level,
      roleCode: dto.roleCode,
      documentType: dto.documentType,
      actorUserId: user.id,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      correlationId: typeof correlation === 'string' ? correlation : undefined,
    });
  }

  private async assertPermission(
    userId: string,
    permissionKey: (typeof PERMISSION_KEYS)[keyof typeof PERMISSION_KEYS],
    companyId: string,
  ): Promise<void> {
    const allowed = await this.permissionService.evaluate(
      userId,
      permissionKey,
      {
        companyId,
      },
    );

    if (!allowed) {
      throw new ForbiddenException({
        code: PERMISSION_ERROR_CODES.FORBIDDEN,
        message: 'Permission denied.',
      });
    }
  }
}

import { tunisDateIso } from '../common/tunis-date';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { CurrentTenancy } from '../organization/organization.decorators';
import { TenancyGuard } from '../organization/tenancy.guard';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { PrismaService } from '../prisma/prisma.service';
import { AUDIT_ACTIONS } from './audit.constants';
import { AuditExportDto, AuditQueryDto } from './audit.dto';
import { AuditQueryService } from './audit-query.service';
import { AuditService } from './audit.service';

@Controller('api/v1/audit')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard)
@RequireModule('audit')
export class AuditController {
  constructor(
    private readonly auditQuery: AuditQueryService,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.auditRead)
  async list(
    @Query() dto: AuditQueryDto,
    @CurrentTenancy() tenancy: { companyId: string },
  ) {
    return this.auditQuery.list(tenancy.companyId, dto);
  }

  @Post('exports')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSION_KEYS.auditExport)
  async export(
    @Body() dto: AuditExportDto,
    @CurrentTenancy() tenancy: { companyId: string },
    @CurrentUser() user: { id: string },
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const csv = await this.auditQuery.exportCsv(tenancy.companyId, dto);
    await this.prisma.$transaction((tx) =>
      this.audit.append(tx, {
        companyId: tenancy.companyId,
        actorUserId: user.id,
        action: AUDIT_ACTIONS.auditExport,
        entityType: 'aud_event',
        afterJson: {
          filters: {
            action: dto.action ?? null,
            entityType: dto.entityType ?? null,
            from: dto.from ?? null,
            to: dto.to ?? null,
          },
        },
      }),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="audit-${tunisDateIso()}.csv"`,
    );
    return csv;
  }
}

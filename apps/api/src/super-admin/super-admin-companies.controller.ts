import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { OrgCompanyStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import type { AuthenticatedRequest } from '../identity/session.guard';
import { PrismaService } from '../prisma/prisma.service';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { SuperAdminSessionGuard } from './super-admin-session.guard';
import { CompanyStatusDto } from './super-admin-keys.dto';

@Controller('api/super-admin/v1/companies')
@UseGuards(SuperAdminSessionGuard)
export class SuperAdminCompaniesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: SuperAdminAuthService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list() {
    const rows = await this.prisma.orgCompany.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        code: true,
        legalName: true,
        status: true,
        country: true,
        currency: true,
      },
    });
    return { items: rows };
  }

  @Patch(':id/status')
  @HttpCode(200)
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: CompanyStatusDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);

    const company = await this.prisma.orgCompany.findUnique({
      where: { id },
      select: { id: true, code: true, legalName: true, status: true },
    });
    if (!company) throw new NotFoundException('Company not found.');

    const status =
      dto.status === 'SUSPENDED'
        ? OrgCompanyStatus.SUSPENDED
        : OrgCompanyStatus.ACTIVE;

    if (company.status !== status) {
      await this.prisma.orgCompany.update({ where: { id }, data: { status } });
      await this.prisma.$transaction((tx) =>
        this.audit.append(tx, {
          companyId: id,
          actorUserId,
          action: AUDIT_ACTIONS.superAdminCompanyStatus,
          entityType: AUDIT_ENTITY_TYPES.orgCompany,
          entityId: id,
          afterJson: { from: company.status, to: status },
        }),
      );
    }

    return { ok: true, id, status };
  }
}

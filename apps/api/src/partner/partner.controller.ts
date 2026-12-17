import {
  Controller,
  Get,
  NotFoundException,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditQueryService } from '../audit/audit-query.service';
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
} from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { BackupService } from '../backup/backup.service';
import { LicenseService } from '../license/license.service';
import { FeatureFlagService } from '../modules-registry/feature-flag.service';
import { ModuleActivationService } from '../modules-registry/module-activation.service';
import { PrismaService } from '../prisma/prisma.service';
import { PartnerAuditQueryDto, PartnerCompanyQueryDto } from './partner.dto';
import { PARTNER_HTTP_CODE } from './partner.constants';
import {
  PartnerSignatureGuard,
  type PartnerRequest,
} from './partner-signature.guard';

function headerValue(req: PartnerRequest, name: string): string | undefined {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

/**
 * Liaison signée avec le Control Center hébergé. Chaque lecture délègue aux
 * services métier d'AUTHORITY et est inscrite dans l'audit chaîné de la
 * société concernée (`mode = PARTNER`).
 */
@Controller('api/partner/v1')
@UseGuards(PartnerSignatureGuard)
export class PartnerController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auditQuery: AuditQueryService,
    private readonly license: LicenseService,
    private readonly backups: BackupService,
    private readonly moduleActivation: ModuleActivationService,
    private readonly featureFlags: FeatureFlagService,
  ) {}

  @Get('health')
  health() {
    return {
      status: 'ok',
      service: 'authority-partner-api',
      version:
        process.env.AUTHORITY_VERSION ??
        process.env.npm_package_version ??
        '0.0.0',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('companies')
  async companies(@Req() req: PartnerRequest) {
    const companies = await this.prisma.orgCompany.findMany({
      where: { deletedAt: null },
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        legalName: true,
        country: true,
        currency: true,
        timezone: true,
        vatNumber: true,
        fiscalMatricule: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    await this.record(req, AUDIT_ACTIONS.partnerCompaniesList, undefined, {
      count: companies.length,
    });
    return { companies };
  }

  @Get('modules')
  async modules(
    @Query() query: PartnerCompanyQueryDto,
    @Req() req: PartnerRequest,
  ) {
    const companyId = query.companyId;
    await this.requireCompany(companyId);
    const [modules, flags] = await Promise.all([
      this.moduleActivation.listForCompany(companyId),
      this.featureFlags.listFlags(companyId),
    ]);
    await this.record(req, AUDIT_ACTIONS.partnerModulesList, companyId, {
      moduleCount: modules.length,
      flagCount: flags.length,
    });
    return { companyId, modules, flags };
  }

  @Get('license')
  async licenseStatus(
    @Query() query: PartnerCompanyQueryDto,
    @Req() req: PartnerRequest,
  ) {
    const companyId = query.companyId;
    await this.requireCompany(companyId);
    const [status, overview, history] = await Promise.all([
      this.license.getStatus(companyId),
      this.license.getAdminOverview(companyId),
      this.license.listHistory(20),
    ]);
    await this.record(req, AUDIT_ACTIONS.partnerLicenseRead, companyId, {
      plan: status.plan,
      licenseStatus: status.status,
    });
    return { companyId, status, overview, history };
  }

  @Get('audit')
  async auditEvents(
    @Query() query: PartnerAuditQueryDto,
    @Req() req: PartnerRequest,
  ) {
    const { companyId, ...filters } = query;
    await this.requireCompany(companyId);
    const page = await this.auditQuery.list(companyId, filters);
    await this.record(req, AUDIT_ACTIONS.partnerAuditRead, companyId, {
      filters: {
        action: filters.action ?? null,
        entityType: filters.entityType ?? null,
        entityId: filters.entityId ?? null,
        actorUserId: filters.actorUserId ?? null,
        from: filters.from ?? null,
        to: filters.to ?? null,
        take: filters.take ?? 50,
      },
      resultCount: page.events.length,
    });
    return page;
  }

  @Get('backups')
  async backupsStatus(
    @Query() query: PartnerCompanyQueryDto,
    @Req() req: PartnerRequest,
  ) {
    const companyId = query.companyId;
    await this.requireCompany(companyId);
    const [dashboard, backups, jobs, restoreRequests] = await Promise.all([
      this.backups.dashboard(companyId),
      this.backups.listBackups(companyId),
      this.backups.listJobs(companyId),
      this.backups.listRestoreRequests(companyId),
    ]);
    await this.record(req, AUDIT_ACTIONS.partnerBackupsRead, companyId, {
      backupCount: backups.backups.length,
      jobCount: jobs.jobs.length,
      restoreRequestCount: restoreRequests.restoreRequests.length,
    });
    return { companyId, dashboard, ...backups, ...jobs, ...restoreRequests };
  }

  private async requireCompany(companyId: string): Promise<void> {
    const company = await this.prisma.orgCompany.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { id: true },
    });
    if (!company) {
      throw new NotFoundException({
        code: PARTNER_HTTP_CODE.companyNotFound,
        message: 'Société inconnue.',
      });
    }
  }

  private async record(
    req: PartnerRequest,
    action: string,
    companyId: string | undefined,
    details: Record<string, unknown>,
  ): Promise<void> {
    const afterJson: Record<string, unknown> = {
      keyId: req.partnerKeyId ?? 'unknown',
      method: req.method,
      path: req.originalUrl,
    };
    for (const [key, value] of Object.entries(details)) {
      if (value !== undefined) afterJson[key] = value;
    }
    const correlationId = headerValue(req, 'x-correlation-id');
    const device = headerValue(req, 'user-agent');
    await this.prisma.$transaction((tx) =>
      this.audit.append(tx, {
        companyId,
        action,
        entityType: AUDIT_ENTITY_TYPES.partnerCall,
        entityId: companyId,
        afterJson: afterJson as Prisma.InputJsonObject,
        ip: req.ip,
        device,
        correlationId,
        mode: 'PARTNER',
      }),
    );
  }
}

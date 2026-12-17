import { HttpStatus, Injectable } from '@nestjs/common';
import { OrgCompany, OrgSite, OrgSiteType } from '@prisma/client';
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  OUTBOX_EVENT_TYPES,
} from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../audit/outbox.service';
import { AuthService } from '../identity/auth.service';
import { LicenseService } from '../license/license.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  COMPANY_RETIRE_CONFIRM_PHRASE,
  COMPANY_RETIRE_ENV_FLAG,
  ORG_ERROR_CODES,
  TenancyContext,
  TENANCY_COOKIES,
  TENANCY_HEADERS,
} from './organization.constants';
import { OrganizationException } from './organization.exception';
import type { UpdateCompanyDto } from './update-company.dto';

type HeaderBag = Record<string, string | string[] | undefined>;
type CookieBag = Record<string, string | undefined>;

@Injectable()
export class TenancyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly licenseService: LicenseService,
    private readonly auditService: AuditService,
    private readonly outboxService: OutboxService,
    private readonly authService: AuthService,
  ) {}

  async listAssignedCompanies(userId: string): Promise<OrgCompany[]> {
    const assignments = await this.prisma.orgUserAssignment.findMany({
      where: { userId, deletedAt: null },
      include: { company: true },
    });

    return assignments.map((assignment) => assignment.company);
  }

  async getCompanyForUser(
    userId: string,
    companyId: string,
  ): Promise<OrgCompany | null> {
    const assignment = await this.prisma.orgUserAssignment.findFirst({
      where: {
        userId,
        companyId,
        deletedAt: null,
      },
      include: { company: true },
    });

    return assignment?.company ?? null;
  }

  /** D338 — update the commercial invoice emitter block. */
  async updateCompany(
    userId: string,
    companyId: string,
    input: UpdateCompanyDto,
  ): Promise<OrgCompany> {
    await this.assertCompanyAccess(userId, companyId);
    const trimmed = (
      v: string | null | undefined,
    ): string | null | undefined => (v == null ? v : v.trim() || null);
    return this.prisma.orgCompany.update({
      where: { id: companyId },
      data: {
        legalName: input.legalName?.trim(),
        addressLine1: trimmed(input.addressLine1),
        addressLine2: trimmed(input.addressLine2),
        city: trimmed(input.city),
        phone: trimmed(input.phone),
        email: trimmed(input.email),
        website: trimmed(input.website),
        fiscalMatricule: trimmed(input.fiscalMatricule),
        factorySite: trimmed(input.factorySite),
        logoDocumentId:
          input.logoDocumentId === undefined ? undefined : input.logoDocumentId,
        country: input.country,
        currency: input.currency,
        timezone: input.timezone?.trim(),
        vatNumber: trimmed(input.vatNumber),
        version: { increment: 1 },
      },
    });
  }

  async listSitesForCompany(
    userId: string,
    companyId: string,
  ): Promise<OrgSite[]> {
    await this.assertCompanyAccess(userId, companyId);

    return this.prisma.orgSite.findMany({
      where: { companyId, deletedAt: null },
      orderBy: { code: 'asc' },
    });
  }

  async createSite(params: {
    userId: string;
    companyId: string;
    input: { code: string; type: OrgSiteType };
    correlationId?: string;
    ip?: string;
    userAgent?: string;
  }): Promise<OrgSite> {
    const { userId, companyId, input, correlationId, ip, userAgent } = params;
    await this.assertCompanyAccess(userId, companyId);
    await this.licenseService.assertCanAddSite(companyId);

    const duplicate = await this.prisma.orgSite.findFirst({
      where: {
        companyId,
        code: input.code,
        deletedAt: null,
      },
    });

    if (duplicate) {
      throw new OrganizationException(
        ORG_ERROR_CODES.SITE_CODE_EXISTS,
        'Site code already exists for this company.',
        409,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const site = await tx.orgSite.create({
        data: {
          companyId,
          code: input.code,
          type: input.type,
        },
      });

      const snapshot = {
        id: site.id,
        companyId: site.companyId,
        code: site.code,
        type: site.type,
        status: site.status,
      };

      await this.auditService.append(tx, {
        companyId,
        actorUserId: userId,
        action: AUDIT_ACTIONS.organizationSiteCreate,
        entityType: AUDIT_ENTITY_TYPES.orgSite,
        entityId: site.id,
        afterJson: snapshot,
        ip,
        device: userAgent,
        correlationId,
      });

      await this.outboxService.enqueue(tx, {
        companyId,
        aggregateType: AUDIT_ENTITY_TYPES.orgSite,
        aggregateId: site.id,
        eventType: OUTBOX_EVENT_TYPES.organizationSiteCreated,
        payloadJson: {
          eventType: OUTBOX_EVENT_TYPES.organizationSiteCreated,
          eventVersion: 1,
          source: 'organization',
          actorId: userId,
          companyId,
          correlationId: correlationId ?? null,
          payload: snapshot,
        },
      });

      return site;
    });
  }

  /**
   * Guarded retirement of a tenant company (e.g. the seeded IDOR test company).
   * Disabled unless AUTHORITY_ALLOW_COMPANY_RETIRE=1; requires typed
   * confirmation, session password step-up, refuses the active company, the
   * last company and any company that still has business rows.
   */
  async retireCompany(params: {
    actorUserId: string;
    actingCompanyId?: string;
    targetCompanyId: string;
    confirmCode: string;
    confirmPhrase: string;
    password: string;
    reason?: string;
    correlationId?: string;
    ip?: string;
    userAgent?: string;
  }): Promise<{
    retired: { id: string; code: string; legalName: string };
    deleted: { devices: number; assignments: number; sites: number };
  }> {
    if (process.env[COMPANY_RETIRE_ENV_FLAG] !== '1') {
      throw new OrganizationException(
        ORG_ERROR_CODES.RETIRE_DISABLED,
        'Company retirement is disabled on this installation.',
        HttpStatus.FORBIDDEN,
      );
    }
    if (!params.actingCompanyId) {
      throw new OrganizationException(
        ORG_ERROR_CODES.CONTEXT_FORBIDDEN,
        'Active company context is required.',
        HttpStatus.FORBIDDEN,
      );
    }
    if (params.targetCompanyId === params.actingCompanyId) {
      throw new OrganizationException(
        ORG_ERROR_CODES.RETIRE_SELF,
        'Cannot retire the active company context.',
        HttpStatus.CONFLICT,
      );
    }

    const target = await this.prisma.orgCompany.findUnique({
      where: { id: params.targetCompanyId },
    });
    if (!target || target.deletedAt) {
      throw new OrganizationException(
        ORG_ERROR_CODES.COMPANY_NOT_FOUND,
        'Company not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (
      params.confirmPhrase !== COMPANY_RETIRE_CONFIRM_PHRASE ||
      params.confirmCode !== target.code
    ) {
      throw new OrganizationException(
        ORG_ERROR_CODES.RETIRE_CONFIRMATION,
        'Typed confirmation (phrase and exact company code) is required.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const remaining = await this.prisma.orgCompany.count({
      where: { id: { not: target.id }, deletedAt: null },
    });
    if (remaining < 1) {
      throw new OrganizationException(
        ORG_ERROR_CODES.LAST_COMPANY,
        'Cannot retire the last remaining company.',
        HttpStatus.CONFLICT,
      );
    }

    await this.authService.verifyCurrentPassword({
      userId: params.actorUserId,
      password: params.password,
      ip: params.ip,
    });

    const inUse = await this.findCompanyBusinessData(target.id);
    if (inUse.length > 0) {
      throw new OrganizationException(
        ORG_ERROR_CODES.COMPANY_HAS_DATA,
        'Company still has business data — retirement refused.',
        HttpStatus.CONFLICT,
        { tables: inUse },
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const devices = await tx.iamDevice.deleteMany({
        where: { companyId: target.id },
      });
      const assignments = await tx.orgUserAssignment.deleteMany({
        where: { companyId: target.id },
      });
      const sites = await tx.orgSite.deleteMany({
        where: { companyId: target.id },
      });
      await tx.orgCompany.delete({ where: { id: target.id } });

      await this.auditService.append(tx, {
        companyId: params.actingCompanyId,
        actorUserId: params.actorUserId,
        action: AUDIT_ACTIONS.organizationCompanyRetire,
        entityType: AUDIT_ENTITY_TYPES.orgCompany,
        entityId: target.id,
        beforeJson: {
          id: target.id,
          code: target.code,
          legalName: target.legalName,
          status: target.status,
          reason: params.reason?.trim() || null,
          deleted: {
            devices: devices.count,
            assignments: assignments.count,
            sites: sites.count,
          },
        },
        ip: params.ip,
        device: params.userAgent,
        correlationId: params.correlationId,
      });

      return {
        retired: {
          id: target.id,
          code: target.code,
          legalName: target.legalName,
        },
        deleted: {
          devices: devices.count,
          assignments: assignments.count,
          sites: sites.count,
        },
      };
    });
  }

  /**
   * Lists tenant tables (besides the org tables removed with the company)
   * that still hold rows for `companyId`. Table names come from
   * information_schema and are double-quoted before the count query.
   */
  private async findCompanyBusinessData(
    companyId: string,
  ): Promise<Array<{ table: string; rows: number }>> {
    const tables = await this.prisma.$queryRaw<
      Array<{ table_schema: string; table_name: string }>
    >`
      SELECT c.table_schema, c.table_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema
       AND t.table_name = c.table_name
      WHERE c.table_schema = current_schema()
        AND t.table_type = 'BASE TABLE'
        AND c.column_name = 'company_id'
        AND c.table_name NOT IN (
          'org_company',
          'org_site',
          'org_user_assignment',
          'iam_device'
        )
      ORDER BY c.table_name
    `;

    const blocked: Array<{ table: string; rows: number }> = [];
    for (const { table_schema, table_name } of tables) {
      const qualified = `"${table_schema.replace(/"/g, '""')}"."${table_name.replace(/"/g, '""')}"`;
      const rows = await this.prisma.$queryRawUnsafe<Array<{ n: number }>>(
        `SELECT COUNT(*)::int AS n FROM (SELECT 1 FROM ${qualified} WHERE "company_id" = $1::uuid LIMIT 1001) s`,
        companyId,
      );
      const n = Number(rows[0]?.n ?? 0);
      if (n > 0) blocked.push({ table: table_name, rows: n });
    }
    return blocked;
  }

  async resolveContext(
    userId: string,
    headers: HeaderBag,
    cookies: CookieBag,
  ): Promise<TenancyContext | null> {
    const companyId = this.readId(headers, cookies, 'company');
    if (!companyId) {
      return null;
    }

    const siteId = this.readId(headers, cookies, 'site');
    await this.assertCompanyAccess(userId, companyId, siteId);
    return { companyId, siteId };
  }

  async assertCompanyAccess(
    userId: string,
    companyId: string,
    siteId?: string,
  ): Promise<void> {
    const company = await this.getCompanyForUser(userId, companyId);
    if (!company || company.deletedAt) {
      throw new OrganizationException(
        ORG_ERROR_CODES.CONTEXT_FORBIDDEN,
        'Company access denied.',
      );
    }

    if (!siteId) {
      return;
    }

    const site = await this.prisma.orgSite.findFirst({
      where: { id: siteId, companyId, deletedAt: null },
    });

    if (!site) {
      throw new OrganizationException(
        ORG_ERROR_CODES.SITE_NOT_FOUND,
        'Site not found for this company.',
        404,
      );
    }

    const assignment = await this.prisma.orgUserAssignment.findFirst({
      where: { userId, companyId, deletedAt: null },
    });

    if (assignment?.siteId && assignment.siteId !== siteId) {
      throw new OrganizationException(
        ORG_ERROR_CODES.CONTEXT_FORBIDDEN,
        'Site access denied for this user assignment.',
      );
    }
  }

  private readId(
    headers: HeaderBag,
    cookies: CookieBag,
    kind: 'company' | 'site',
  ): string | undefined {
    const headerKey =
      kind === 'company' ? TENANCY_HEADERS.companyId : TENANCY_HEADERS.siteId;
    const cookieKey =
      kind === 'company' ? TENANCY_COOKIES.companyId : TENANCY_COOKIES.siteId;

    const headerValue = headers[headerKey] ?? headers[headerKey.toLowerCase()];
    if (typeof headerValue === 'string' && headerValue.length > 0) {
      return headerValue;
    }

    const cookieValue = cookies[cookieKey];
    return cookieValue && cookieValue.length > 0 ? cookieValue : undefined;
  }
}

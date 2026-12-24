import { NotFoundException } from '@nestjs/common';
import { AuditQueryService } from '../audit/audit-query.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { BackupService } from '../backup/backup.service';
import { LicenseService } from '../license/license.service';
import { FeatureFlagService } from '../modules-registry/feature-flag.service';
import { ModuleActivationService } from '../modules-registry/module-activation.service';
import { PrismaService } from '../prisma/prisma.service';
import { PartnerController } from './partner.controller';
import type { PartnerRequest } from './partner-signature.guard';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';

function partnerRequest(path = '/api/partner/v1/companies'): PartnerRequest {
  return {
    method: 'GET',
    originalUrl: path,
    ip: '203.0.113.10',
    headers: { 'user-agent': 'cc-client', 'x-correlation-id': 'corr-1' },
    partnerKeyId: 'control-center-test',
  } as unknown as PartnerRequest;
}

describe('PartnerController', () => {
  let prisma: {
    orgCompany: { findMany: jest.Mock; findFirst: jest.Mock };
    $transaction: jest.Mock;
  };
  let audit: { append: jest.Mock };
  let auditQuery: { list: jest.Mock };
  let license: {
    getStatus: jest.Mock;
    getAdminOverview: jest.Mock;
    listHistory: jest.Mock;
  };
  let backups: {
    dashboard: jest.Mock;
    listBackups: jest.Mock;
    listJobs: jest.Mock;
    listRestoreRequests: jest.Mock;
  };
  let moduleActivation: { listForCompany: jest.Mock };
  let featureFlags: { listFlags: jest.Mock };
  let controller: PartnerController;

  beforeEach(() => {
    prisma = {
      orgCompany: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: COMPANY_ID,
            code: 'DEMO',
            legalName: 'Fattorie Covelli',
          },
        ]),
        findFirst: jest.fn().mockResolvedValue({ id: COMPANY_ID }),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb({})),
    };
    audit = { append: jest.fn().mockResolvedValue({ id: 'evt-1' }) };
    auditQuery = {
      list: jest.fn().mockResolvedValue({ events: [], nextCursor: null }),
    };
    license = {
      getStatus: jest.fn().mockResolvedValue({ plan: 'pro', status: 'ACTIVE' }),
      getAdminOverview: jest.fn().mockResolvedValue({ configured: true }),
      listHistory: jest.fn().mockResolvedValue([]),
    };
    backups = {
      dashboard: jest.fn().mockResolvedValue({ total: 1 }),
      listBackups: jest.fn().mockResolvedValue({ backups: [{ id: 'b1' }] }),
      listJobs: jest.fn().mockResolvedValue({ jobs: [] }),
      listRestoreRequests: jest.fn().mockResolvedValue({ restoreRequests: [] }),
    };
    moduleActivation = {
      listForCompany: jest
        .fn()
        .mockResolvedValue([{ key: 'sales', status: 'ENABLED' }]),
    };
    featureFlags = {
      listFlags: jest
        .fn()
        .mockResolvedValue([{ flagKey: 'f1', enabled: true }]),
    };
    controller = new PartnerController(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      auditQuery as unknown as AuditQueryService,
      license as unknown as LicenseService,
      backups as unknown as BackupService,
      moduleActivation as unknown as ModuleActivationService,
      featureFlags as unknown as FeatureFlagService,
    );
  });

  it('health reports the partner service without touching the database', () => {
    const result = controller.health();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('authority-partner-api');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('lists companies and appends a chained partner audit event', async () => {
    const result = await controller.companies(partnerRequest());
    expect(result.companies).toHaveLength(1);
    expect(audit.append).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        action: AUDIT_ACTIONS.partnerCompaniesList,
        entityType: AUDIT_ENTITY_TYPES.partnerCall,
        companyId: undefined,
        mode: 'PARTNER',
        correlationId: 'corr-1',
        device: 'cc-client',
        afterJson: expect.objectContaining({
          keyId: 'control-center-test',
          count: 1,
        }),
      }),
    );
  });

  it('returns modules and flags for a known company and audits it', async () => {
    const result = await controller.modules(
      { companyId: COMPANY_ID },
      partnerRequest('/api/partner/v1/modules?companyId=' + COMPANY_ID),
    );
    expect(result.modules).toEqual([{ key: 'sales', status: 'ENABLED' }]);
    expect(result.flags).toEqual([{ flagKey: 'f1', enabled: true }]);
    expect(audit.append).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        companyId: COMPANY_ID,
        entityId: COMPANY_ID,
        action: AUDIT_ACTIONS.partnerModulesList,
        mode: 'PARTNER',
      }),
    );
  });

  it('rejects an unknown company before delegating or auditing', async () => {
    prisma.orgCompany.findFirst.mockResolvedValueOnce(null);
    await expect(
      controller.modules({ companyId: COMPANY_ID }, partnerRequest()),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(moduleActivation.listForCompany).not.toHaveBeenCalled();
    expect(audit.append).not.toHaveBeenCalled();
  });

  it('delegates license status to LicenseService', async () => {
    const result = await controller.licenseStatus(
      { companyId: COMPANY_ID },
      partnerRequest(),
    );
    expect(result.status).toEqual({ plan: 'pro', status: 'ACTIVE' });
    expect(license.getStatus).toHaveBeenCalledWith(COMPANY_ID);
    expect(license.getAdminOverview).toHaveBeenCalledWith(COMPANY_ID);
    expect(license.listHistory).toHaveBeenCalledWith(20);
    expect(audit.append).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        action: AUDIT_ACTIONS.partnerLicenseRead,
        companyId: COMPANY_ID,
      }),
    );
  });

  it('passes audit filters without companyId to AuditQueryService', async () => {
    await controller.auditEvents(
      {
        companyId: COMPANY_ID,
        action: 'partner.',
        entityType: 'partner_call',
        take: 10,
      },
      partnerRequest(),
    );
    expect(auditQuery.list).toHaveBeenCalledWith(COMPANY_ID, {
      action: 'partner.',
      entityType: 'partner_call',
      take: 10,
    });
    expect(audit.append).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        action: AUDIT_ACTIONS.partnerAuditRead,
        companyId: COMPANY_ID,
      }),
    );
  });

  it('aggregates backup data for a company', async () => {
    const result = await controller.backupsStatus(
      { companyId: COMPANY_ID },
      partnerRequest(),
    );
    expect(result).toMatchObject({
      companyId: COMPANY_ID,
      dashboard: { total: 1 },
      backups: [{ id: 'b1' }],
      jobs: [],
      restoreRequests: [],
    });
    expect(audit.append).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        action: AUDIT_ACTIONS.partnerBackupsRead,
        companyId: COMPANY_ID,
      }),
    );
  });
});

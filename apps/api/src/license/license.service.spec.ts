import { LicenseService } from './license.service';
import { signLicensePayload } from './license-crypto';
import {
  LICENSE_CACHE_KEY,
  LICENSE_ERROR_CODES,
  type LicensePayload,
} from './license.constants';
import { LicenseException } from './license.exception';

describe('LicenseService limits', () => {
  const basePayload: LicensePayload = {
    plan: 'demo',
    maxSites: 2,
    maxUsers: 3,
    expiresAt: '2027-12-31T23:59:59.000Z',
    issuedAt: '2026-01-01T00:00:00.000Z',
  };
  const signature = signLicensePayload(basePayload);

  let prisma: {
    orgSite: { count: jest.Mock };
    iamUser: { count: jest.Mock };
    licCurrent: { findFirst: jest.Mock };
  };
  let redis: {
    getJson: jest.Mock;
    setJson: jest.Mock;
    del: jest.Mock;
  };
  let service: LicenseService;

  beforeEach(() => {
    prisma = {
      orgSite: { count: jest.fn().mockResolvedValue(0) },
      iamUser: { count: jest.fn().mockResolvedValue(0) },
      licCurrent: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'lic-1',
          payloadJson: basePayload,
          signature,
          source: 'SIGNED',
        }),
      },
    };
    redis = {
      getJson: jest.fn().mockImplementation((key: string) => {
        if (key !== LICENSE_CACHE_KEY) {
          return Promise.resolve(null);
        }
        return Promise.resolve({
          payload: basePayload,
          signature,
          status: 'active',
        });
      }),
      setJson: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    };

    service = new LicenseService(prisma as never, redis as never);
  });

  it('blocks site creation when the company site limit is reached', async () => {
    prisma.orgSite.count.mockResolvedValue(2);

    await expect(
      service.assertCanAddSite('company-demo'),
    ).rejects.toBeInstanceOf(LicenseException);
    await expect(
      service.assertCanAddSite('company-demo'),
    ).rejects.toMatchObject({
      code: LICENSE_ERROR_CODES.LIMIT_SITES,
    });
  });

  it('blocks user provisioning when the license user limit is reached', async () => {
    prisma.iamUser.count.mockResolvedValue(3);

    await expect(service.assertCanAddUser()).rejects.toBeInstanceOf(
      LicenseException,
    );
    await expect(service.assertCanAddUser()).rejects.toMatchObject({
      code: LICENSE_ERROR_CODES.LIMIT_USERS,
    });
  });

  it('keeps every module available when no license is configured', async () => {
    redis.getJson.mockResolvedValue(null);
    prisma.licCurrent.findFirst.mockResolvedValue(null);

    await expect(service.getAllowedModuleKeys()).resolves.toBe('*');
    await expect(service.isModuleAllowed('production')).resolves.toBe(true);
  });

  it('applies the demo module set and always-on core modules', async () => {
    redis.getJson.mockResolvedValue(null);
    const nowMs = Date.now();
    const demoPayload: LicensePayload = {
      plan: 'demo',
      maxSites: 1,
      maxUsers: 5,
      issuedAt: new Date(nowMs - 60 * 60 * 1000).toISOString(),
      expiresAt: new Date(nowMs + 29 * 24 * 60 * 60 * 1000).toISOString(),
    };
    prisma.licCurrent.findFirst.mockResolvedValue({
      id: 'lic-demo',
      payloadJson: demoPayload,
      signature: 'DEMO',
      source: 'DEMO',
    });

    await expect(service.isModuleAllowed('sales')).resolves.toBe(true);
    await expect(service.isModuleAllowed('production')).resolves.toBe(false);
    await expect(service.isModuleAllowed('identity')).resolves.toBe(true);
  });

  it('restricts the admin overview to always-on modules once expired', async () => {
    redis.getJson.mockResolvedValue(null);
    const expiredDemo: LicensePayload = {
      plan: 'demo',
      maxSites: 1,
      maxUsers: 5,
      issuedAt: '2026-01-01T00:00:00.000Z',
      expiresAt: '2026-02-01T00:00:00.000Z',
    };
    prisma.licCurrent.findFirst.mockResolvedValue({
      id: 'lic-demo-expired',
      payloadJson: expiredDemo,
      signature: 'DEMO',
      source: 'DEMO',
    });

    const overview = await service.getAdminOverview('company-demo');
    expect(overview.status).toBe('expired');
    expect(overview.moduleKeys).toEqual(
      expect.arrayContaining([
        'identity',
        'platform',
        'settings',
        'backup',
        'audit',
      ]),
    );
    expect(overview.moduleKeys).not.toEqual(expect.arrayContaining(['sales']));
    await expect(service.isModuleAllowed('sales')).resolves.toBe(false);
  });
});

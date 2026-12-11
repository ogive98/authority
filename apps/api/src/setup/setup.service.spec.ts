import { HttpException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SETUP_ERROR_CODES } from './setup.constants';
import { SetupService } from './setup.service';

type Tx = {
  iamSuperAdminMembership: { count: jest.Mock; create: jest.Mock };
  iamUser: { findFirst: jest.Mock; upsert: jest.Mock };
  iamMfaDevice: { findFirst: jest.Mock; create: jest.Mock; update: jest.Mock };
  iamRecoveryCode: { updateMany: jest.Mock; createMany: jest.Mock };
};

function txMock(overrides: Partial<Tx> = {}): Tx {
  return {
    iamSuperAdminMembership: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({}),
      ...overrides.iamSuperAdminMembership,
    },
    iamUser: {
      findFirst: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({ id: 'user-1' }),
      ...overrides.iamUser,
    },
    iamMfaDevice: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      ...overrides.iamMfaDevice,
    },
    iamRecoveryCode: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 3 }),
      ...overrides.iamRecoveryCode,
    },
  };
}

function buildService(tx: Tx) {
  const prisma = {
    iamSuperAdminMembership: { count: jest.fn().mockResolvedValue(0) },
    $transaction: jest.fn((fn: (client: Tx) => Promise<unknown>) => fn(tx)),
  };
  return {
    service: new SetupService(prisma as unknown as PrismaService),
    prisma,
  };
}

describe('SetupService', () => {
  const previousKey = process.env.AUTHORITY_MFA_ENCRYPTION_KEY;

  beforeAll(() => {
    process.env.AUTHORITY_MFA_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  });

  afterAll(() => {
    if (previousKey === undefined) {
      delete process.env.AUTHORITY_MFA_ENCRYPTION_KEY;
    } else {
      process.env.AUTHORITY_MFA_ENCRYPTION_KEY = previousKey;
    }
  });

  it('reports needsSetup while no super-admin membership exists', async () => {
    const tx = txMock();
    const { service, prisma } = buildService(tx);
    await expect(service.status()).resolves.toEqual({ needsSetup: true });
    prisma.iamSuperAdminMembership.count.mockResolvedValueOnce(2);
    await expect(service.status()).resolves.toEqual({ needsSetup: false });
  });

  it('creates the owner account, membership and TOTP device', async () => {
    const tx = txMock();
    const { service } = buildService(tx);

    const result = await service.createSuperAdmin({
      username: 'ClientPassager',
      password: 'Orbitale#47Qmza',
    });

    expect(result.username).toBe('clientpassager');
    expect(result.email).toBe('superadmin@authority.local');
    expect(result.otpauth).toContain('otpauth://totp/AUTHORITY:');
    expect(result.otpauth).toContain('secret=');
    expect(result.recoveryCodes).toHaveLength(3);
    for (const code of result.recoveryCodes) {
      expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    }

    const upsertArg = tx.iamUser.upsert.mock.calls[0][0];
    expect(upsertArg.where).toEqual({ email: 'superadmin@authority.local' });
    expect(upsertArg.create.username).toBe('clientpassager');
    expect(upsertArg.create.passwordHash).toMatch(/^\$argon2id\$/);

    expect(tx.iamSuperAdminMembership.create).toHaveBeenCalledTimes(1);
    expect(tx.iamMfaDevice.create).toHaveBeenCalledTimes(1);
    expect(tx.iamRecoveryCode.createMany).toHaveBeenCalledTimes(1);
    expect(tx.iamRecoveryCode.createMany.mock.calls[0][0].data).toHaveLength(3);
  });

  it('rejects a password that violates the policy', async () => {
    const tx = txMock();
    const { service, prisma } = buildService(tx);

    await expect(
      service.createSuperAdmin({
        username: 'clientpassager',
        password: 'password123',
      }),
    ).rejects.toMatchObject({
      code: SETUP_ERROR_CODES.PASSWORD_POLICY,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses once the installation is already configured', async () => {
    const tx = txMock({
      iamSuperAdminMembership: {
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn(),
      },
    });
    const { service } = buildService(tx);

    const promise = service.createSuperAdmin({
      username: 'clientpassager',
      password: 'Orbitale#47Qmza',
    });
    await expect(promise).rejects.toBeInstanceOf(HttpException);
    await expect(promise).rejects.toMatchObject({
      code: SETUP_ERROR_CODES.ALREADY_COMPLETED,
    });
    expect(tx.iamUser.upsert).not.toHaveBeenCalled();
  });

  it('refuses a username already used by another account', async () => {
    const tx = txMock({
      iamUser: {
        findFirst: jest.fn().mockResolvedValue({ email: 'other@example.com' }),
        upsert: jest.fn(),
      },
    });
    const { service } = buildService(tx);

    await expect(
      service.createSuperAdmin({
        username: 'clientpassager',
        password: 'Orbitale#47Qmza',
      }),
    ).rejects.toMatchObject({
      code: SETUP_ERROR_CODES.USERNAME_TAKEN,
    });
  });
});

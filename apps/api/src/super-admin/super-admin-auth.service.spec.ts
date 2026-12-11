import {
  IamLifecycleStatus,
  IamSessionRealm,
  IamUserStatus,
} from '@prisma/client';
import { AuthService } from '../identity/auth.service';
import { IDENTITY_ERROR_CODES } from '../identity/identity.constants';
import { SessionService } from '../identity/session.service';
import { encryptMfaSecret, signMfaChallenge } from './mfa-crypto';
import { generateRecoveryBatch, verifyRecoverySet } from './recovery-codes';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { SUPER_ADMIN_ERROR_CODES } from './super-admin.constants';
import { TotpService } from './totp.service';

jest.mock('./recovery-codes', () => ({
  ...jest.requireActual('./recovery-codes'),
  generateRecoveryBatch: jest.fn(),
  verifyRecoverySet: jest.fn(),
}));

const mockedGenerateRecoveryBatch = jest.mocked(generateRecoveryBatch);
const mockedVerifyRecoverySet = jest.mocked(verifyRecoverySet);

describe('SuperAdminAuthService', () => {
  const saUser = {
    id: 'sa-1',
    email: 'superadmin@authority.local',
    displayName: 'Super Admin',
    status: IamUserStatus.ACTIVE,
    locale: 'fr-TN',
    timezone: 'Africa/Tunis',
    mfaEnabled: true,
    passwordHash: 'hash',
    deletedAt: null,
  };

  let prisma: {
    iamSuperAdminMembership: { findUnique: jest.Mock; findMany: jest.Mock };
    iamMfaDevice: { findFirst: jest.Mock; update: jest.Mock };
    iamLoginAttempt: { create: jest.Mock };
    iamUser: { findUniqueOrThrow: jest.Mock };
    iamRecoveryCode: { updateMany: jest.Mock; createMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let authService: { authenticatePassword: jest.Mock; toMeResponse: jest.Mock };
  let sessionService: { createSession: jest.Mock };
  let totpService: TotpService;
  let service: SuperAdminAuthService;

  beforeEach(() => {
    prisma = {
      iamSuperAdminMembership: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      iamMfaDevice: { findFirst: jest.fn(), update: jest.fn() },
      iamLoginAttempt: { create: jest.fn().mockResolvedValue({}) },
      iamUser: { findUniqueOrThrow: jest.fn().mockResolvedValue(saUser) },
      iamRecoveryCode: {
        updateMany: jest.fn().mockResolvedValue({ count: 3 }),
        createMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
      $transaction: jest
        .fn()
        .mockImplementation((operations: Promise<unknown>[]) =>
          Promise.all(operations),
        ),
    };
    authService = {
      authenticatePassword: jest.fn().mockResolvedValue(saUser),
      toMeResponse: jest.fn().mockImplementation((user: typeof saUser) => ({
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        status: user.status,
        locale: user.locale,
        timezone: user.timezone,
        mfaEnabled: user.mfaEnabled,
      })),
    };
    sessionService = {
      createSession: jest.fn().mockResolvedValue({
        session: {
          id: 'sa-session-1',
          expiresAt: new Date('2099-12-31T00:00:00.000Z'),
        },
        token: 'sa-token',
      }),
    };
    totpService = new TotpService();
    service = new SuperAdminAuthService(
      prisma as never,
      authService as unknown as AuthService,
      sessionService as unknown as SessionService,
      totpService,
    );
    delete process.env.AUTHORITY_SUPER_ADMIN_MFA_ENFORCED;
    mockedGenerateRecoveryBatch.mockResolvedValue({
      batchId: 'batch-2',
      codes: ['AAAAA-11111', 'BBBBB-22222', 'CCCCC-33333'],
      hashes: ['hash-a', 'hash-b', 'hash-c'],
    });
    mockedVerifyRecoverySet.mockReset();
    mockedVerifyRecoverySet.mockResolvedValue(true);
  });

  afterEach(() => {
    delete process.env.AUTHORITY_SUPER_ADMIN_MFA_ENFORCED;
  });

  it('creates a SUPER_ADMIN session when MFA is not enforced', async () => {
    prisma.iamSuperAdminMembership.findUnique.mockResolvedValue({
      status: IamLifecycleStatus.ACTIVE,
    });
    prisma.iamUser.findUniqueOrThrow.mockResolvedValue(saUser);

    const result = await service.login({
      email: saUser.email,
      password: 'SuperAdminPass123!',
    });

    expect(result.mfaRequired).toBe(false);
    if (!result.mfaRequired) {
      expect(result.token).toBe('sa-token');
    }
    expect(sessionService.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: saUser.id,
        realm: IamSessionRealm.SUPER_ADMIN,
      }),
    );
  });

  it('rejects business users without membership using the same credentials error', async () => {
    prisma.iamSuperAdminMembership.findUnique.mockResolvedValue(null);

    await expect(
      service.login({ email: saUser.email, password: 'SuperAdminPass123!' }),
    ).rejects.toMatchObject({
      code: IDENTITY_ERROR_CODES.INVALID_CREDENTIALS,
    });
    expect(sessionService.createSession).not.toHaveBeenCalled();
  });

  it('requires TOTP when MFA is enforced', async () => {
    process.env.AUTHORITY_SUPER_ADMIN_MFA_ENFORCED = 'true';
    prisma.iamSuperAdminMembership.findUnique.mockResolvedValue({
      status: IamLifecycleStatus.ACTIVE,
    });
    prisma.iamMfaDevice.findFirst.mockResolvedValue({
      id: 'mfa-1',
      secretEnc: encryptMfaSecret('JBSWY3DPEHPK3PXP'),
    });

    const result = await service.login({
      email: saUser.email,
      password: 'SuperAdminPass123!',
    });

    expect(result.mfaRequired).toBe(true);
    if (result.mfaRequired) {
      expect(result.mfaToken).toContain('.');
    }
    expect(sessionService.createSession).not.toHaveBeenCalled();
  });

  it('completes login after a valid TOTP', async () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    prisma.iamSuperAdminMembership.findUnique.mockResolvedValue({
      status: IamLifecycleStatus.ACTIVE,
    });
    prisma.iamMfaDevice.findFirst.mockResolvedValue({
      id: 'mfa-1',
      secretEnc: encryptMfaSecret(secret),
    });
    prisma.iamUser.findUniqueOrThrow.mockResolvedValue(saUser);

    const mfaToken = signMfaChallenge({
      userId: saUser.id,
      exp: Date.now() + 60_000,
      realm: IamSessionRealm.SUPER_ADMIN,
    });
    const code = totpService.generate(secret);

    const result = await service.verifyMfa({ mfaToken, code });
    expect(result.token).toBe('sa-token');
    expect(prisma.iamMfaDevice.update).toHaveBeenCalled();
  });

  it('rejects an invalid TOTP code', async () => {
    prisma.iamSuperAdminMembership.findUnique.mockResolvedValue({
      status: IamLifecycleStatus.ACTIVE,
    });
    prisma.iamMfaDevice.findFirst.mockResolvedValue({
      id: 'mfa-1',
      secretEnc: encryptMfaSecret('JBSWY3DPEHPK3PXP'),
    });

    const mfaToken = signMfaChallenge({
      userId: saUser.id,
      exp: Date.now() + 60_000,
      realm: IamSessionRealm.SUPER_ADMIN,
    });

    await expect(
      service.verifyMfa({ mfaToken, code: '000000' }),
    ).rejects.toMatchObject({
      code: SUPER_ADMIN_ERROR_CODES.MFA_INVALID,
    });
  });

  it('logs in with three recovery keys and rotates the set', async () => {
    prisma.iamSuperAdminMembership.findMany.mockResolvedValue([
      {
        userId: saUser.id,
        user: {
          id: saUser.id,
          email: saUser.email,
          status: IamUserStatus.ACTIVE,
          deletedAt: null,
          recoveryCodes: [
            { id: 'rc-1', codeHash: 'hash-a' },
            { id: 'rc-2', codeHash: 'hash-b' },
            { id: 'rc-3', codeHash: 'hash-c' },
          ],
        },
      },
    ]);

    const result = await service.loginWithRecovery({
      codes: ['AAAAA-11111', 'BBBBB-22222', 'CCCCC-33333'],
    });

    expect(result.token).toBe('sa-token');
    expect(result.recoveryCodes).toEqual([
      'AAAAA-11111',
      'BBBBB-22222',
      'CCCCC-33333',
    ]);
    expect(mockedVerifyRecoverySet).toHaveBeenCalledWith(
      ['hash-a', 'hash-b', 'hash-c'],
      ['AAAAA-11111', 'BBBBB-22222', 'CCCCC-33333'],
    );
    expect(prisma.iamRecoveryCode.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['rc-1', 'rc-2', 'rc-3'] } },
      }),
    );
    expect(prisma.iamRecoveryCode.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: saUser.id,
          batchId: 'batch-2',
          position: 1,
          codeHash: 'hash-a',
        },
        {
          userId: saUser.id,
          batchId: 'batch-2',
          position: 2,
          codeHash: 'hash-b',
        },
        {
          userId: saUser.id,
          batchId: 'batch-2',
          position: 3,
          codeHash: 'hash-c',
        },
      ],
    });
  });

  it('rejects wrong recovery keys and records the failed attempt', async () => {
    prisma.iamSuperAdminMembership.findMany.mockResolvedValue([
      {
        userId: saUser.id,
        user: {
          id: saUser.id,
          email: saUser.email,
          status: IamUserStatus.ACTIVE,
          deletedAt: null,
          recoveryCodes: [
            { id: 'rc-1', codeHash: 'hash-a' },
            { id: 'rc-2', codeHash: 'hash-b' },
            { id: 'rc-3', codeHash: 'hash-c' },
          ],
        },
      },
    ]);
    mockedVerifyRecoverySet.mockResolvedValue(false);

    await expect(
      service.loginWithRecovery({
        codes: ['AAAAA-11111', 'BBBBB-22222', 'CCCCC-33333'],
      }),
    ).rejects.toMatchObject({
      code: SUPER_ADMIN_ERROR_CODES.RECOVERY_INVALID,
    });
    expect(prisma.iamRecoveryCode.createMany).not.toHaveBeenCalled();
    expect(prisma.iamLoginAttempt.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ email: 'recovery' }),
      }),
    );
  });

  it('requires exactly three recovery keys', async () => {
    await expect(
      service.loginWithRecovery({ codes: ['AAAAA-11111', 'BBBBB-22222'] }),
    ).rejects.toMatchObject({
      code: SUPER_ADMIN_ERROR_CODES.RECOVERY_INVALID,
    });
    expect(prisma.iamSuperAdminMembership.findMany).not.toHaveBeenCalled();
  });
});

import { HttpException } from '@nestjs/common';
import { IamLifecycleStatus, IamUserStatus } from '@prisma/client';
import { AuthService } from '../identity/auth.service';
import { SessionService } from '../identity/session.service';
import { PrismaService } from '../prisma/prisma.service';
import { hashEnrollmentCode } from './passkey-access';
import { PasskeyService } from './passkey.service';
import { SUPER_ADMIN_ERROR_CODES } from './super-admin.constants';

jest.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: jest.fn(),
  generateAuthenticationOptions: jest.fn(),
  verifyRegistrationResponse: jest.fn(),
  verifyAuthenticationResponse: jest.fn(),
}));

const activeUser = {
  id: 'user-1',
  email: 'owner@example.test',
  username: 'owner',
  displayName: 'Propriétaire',
  status: IamUserStatus.ACTIVE,
  deletedAt: null,
};

const activeMembership = {
  id: 'membership-1',
  userId: 'user-1',
  status: IamLifecycleStatus.ACTIVE,
};

function build() {
  const prisma = {
    iamSuperAdminMembership: {
      findMany: jest.fn().mockResolvedValue([activeMembership]),
      findUnique: jest.fn().mockResolvedValue(activeMembership),
    },
    iamUser: {
      findUnique: jest.fn().mockResolvedValue(activeUser),
    },
    iamPasskeyCredential: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
    },
    iamPasskeyEnrollment: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    iamPasskeyChallenge: {
      create: jest.fn().mockResolvedValue({ id: 'challenge-1' }),
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    iamLoginAttempt: { create: jest.fn().mockResolvedValue({}) },
  } as unknown as Record<string, unknown> & {
    $transaction: jest.Mock;
  };
  prisma.$transaction = jest.fn(async (arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: unknown) => Promise<unknown>)(prisma)
      : Promise.all(arg as Promise<unknown>[]),
  );

  const sessions = { createSession: jest.fn() };
  const auth = {
    toMeResponse: jest.fn((user: { id: string; email: string }) => ({
      id: user.id,
      email: user.email,
    })),
  };

  const service = new PasskeyService(
    prisma as unknown as PrismaService,
    sessions as unknown as SessionService,
    auth as unknown as AuthService,
  );
  return { service, prisma, sessions, auth };
}

function expectCode(error: unknown, code: string) {
  expect(error).toBeInstanceOf(HttpException);
  const body = (error as HttpException).getResponse() as { code?: string };
  expect(body.code).toBe(code);
}

async function expectRejects(promise: Promise<unknown>, code: string) {
  try {
    await promise;
  } catch (error) {
    expectCode(error, code);
    return;
  }
  throw new Error(`Refus attendu : ${code}`);
}

describe('PasskeyService', () => {
  it('signale l’absence de clé quand aucun super-admin n’existe', async () => {
    const { service, prisma } = build();
    (
      prisma as unknown as {
        iamSuperAdminMembership: { findMany: jest.Mock };
      }
    ).iamSuperAdminMembership.findMany.mockResolvedValue([]);

    await expect(service.status()).resolves.toEqual({
      enrolled: false,
      devices: 0,
    });
  });

  it('compte les appareils du super-admin unique', async () => {
    const { service, prisma } = build();
    (
      prisma as unknown as {
        iamPasskeyCredential: { count: jest.Mock };
      }
    ).iamPasskeyCredential.count.mockResolvedValue(2);

    await expect(service.status()).resolves.toEqual({
      enrolled: true,
      devices: 2,
    });
  });

  it('génère un code haché et invalide les codes précédents', async () => {
    const { service, prisma } = build();
    const result = await service.createEnrollment('user-1', '127.0.0.1');

    expect(result.code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    const calls = prisma as unknown as {
      iamPasskeyEnrollment: {
        updateMany: jest.Mock;
        create: jest.Mock;
      };
    };
    expect(calls.iamPasskeyEnrollment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1', usedAt: null } }),
    );
    expect(calls.iamPasskeyEnrollment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tokenHash: hashEnrollmentCode(result.code),
          createdIp: '127.0.0.1',
        }),
      }),
    );
    expect(new Date(result.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('refuse un code d’enrôlement déjà utilisé', async () => {
    const { service, prisma } = build();
    (
      prisma as unknown as {
        iamPasskeyEnrollment: { findUnique: jest.Mock };
      }
    ).iamPasskeyEnrollment.findUnique.mockResolvedValue({
      id: 'enrollment-1',
      userId: 'user-1',
      usedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      attempts: 0,
    });

    await expectRejects(
      service.startEnrollment('ABCDEFGHIJ', {
        rpID: 'poste.tailnet-abc.ts.net',
        origin: 'https://poste.tailnet-abc.ts.net',
      }),
      SUPER_ADMIN_ERROR_CODES.PASSKEY_ENROLLMENT,
    );
  });

  it('refuse la connexion quand plusieurs super-admins existent', async () => {
    const { service, prisma } = build();
    (
      prisma as unknown as {
        iamSuperAdminMembership: { findMany: jest.Mock };
      }
    ).iamSuperAdminMembership.findMany.mockResolvedValue([
      activeMembership,
      { ...activeMembership, id: 'membership-2', userId: 'user-2' },
    ]);

    await expectRejects(
      service.startAuthentication({
        rpID: 'poste.tailnet-abc.ts.net',
        origin: 'https://poste.tailnet-abc.ts.net',
      }),
      SUPER_ADMIN_ERROR_CODES.PASSKEY_NOT_ENROLLED,
    );
  });

  it('refuse un défi de connexion déjà consommé', async () => {
    const { service, prisma } = build();
    (
      prisma as unknown as {
        iamPasskeyChallenge: { findUnique: jest.Mock };
      }
    ).iamPasskeyChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      purpose: 'LOGIN',
      challenge: 'abc',
      userId: 'user-1',
      rpId: 'poste.tailnet-abc.ts.net',
      origin: 'https://poste.tailnet-abc.ts.net',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: new Date(),
    });

    await expectRejects(
      service.finishAuthentication({
        challengeId: 'challenge-1',
        response: { id: 'credential-1' },
      }),
      SUPER_ADMIN_ERROR_CODES.PASSKEY_CHALLENGE,
    );
  });

  it('refuse une clé révoquée et journalise l’échec', async () => {
    const { service, prisma } = build();
    const mock = prisma as unknown as {
      iamPasskeyChallenge: { findUnique: jest.Mock };
      iamPasskeyCredential: { findUnique: jest.Mock };
      iamLoginAttempt: { create: jest.Mock };
    };
    mock.iamPasskeyChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      purpose: 'LOGIN',
      challenge: 'abc',
      userId: 'user-1',
      rpId: 'poste.tailnet-abc.ts.net',
      origin: 'https://poste.tailnet-abc.ts.net',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
    });
    mock.iamPasskeyCredential.findUnique.mockResolvedValue({
      id: 'credential-1',
      userId: 'user-1',
      status: IamLifecycleStatus.REVOKED,
    });

    await expectRejects(
      service.finishAuthentication({
        challengeId: 'challenge-1',
        response: { id: 'credential-1' },
        ip: '100.64.0.7',
      }),
      SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
    );
    expect(mock.iamLoginAttempt.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ success: false, ip: '100.64.0.7' }),
      }),
    );
  });

  it('révoque un appareil du super-admin', async () => {
    const { service, prisma } = build();
    const mock = prisma as unknown as {
      iamPasskeyCredential: { findFirst: jest.Mock; update: jest.Mock };
    };
    mock.iamPasskeyCredential.findFirst.mockResolvedValue({
      id: 'credential-1',
      userId: 'user-1',
      status: IamLifecycleStatus.ACTIVE,
    });

    await service.revoke('user-1', 'credential-1');

    expect(mock.iamPasskeyCredential.update).toHaveBeenCalledWith({
      where: { id: 'credential-1' },
      data: expect.objectContaining({
        status: IamLifecycleStatus.REVOKED,
      }),
    });
  });

  it('refuse de révoquer un appareil inconnu', async () => {
    const { service } = build();
    await expectRejects(
      service.revoke('user-1', 'nope'),
      SUPER_ADMIN_ERROR_CODES.NOT_FOUND,
    );
  });
});

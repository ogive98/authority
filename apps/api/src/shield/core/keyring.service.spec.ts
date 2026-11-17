import { ShdKeyKind, ShdKeyStatus } from '@prisma/client';
import { ShieldCryptoEngine } from './crypto-engine.service';
import { KEYRING_UNLOCK_TTL_MS, ShieldKeyringService } from './keyring.service';
import type { PrismaService } from '../../prisma/prisma.service';

type Row = {
  id: string;
  keyringId: string;
  kind: ShdKeyKind;
  version: number;
  status: ShdKeyStatus;
  algorithm: string;
  publicKey: string | null;
  wrappedKey: string;
  wrapIv: string;
  wrapTag: string;
  createdAt: Date;
  retiredAt: Date | null;
};

type Keyring = {
  id: string;
  companyId: string;
  kdf: string;
  kdfSalt: string;
  kdfParams: unknown;
  currentVersion: number;
  createdAt: Date;
  updatedAt: Date;
  keys: Row[];
};

function fakePrisma() {
  const rings = new Map<string, Keyring>();
  let seq = 0;
  const find = (companyId: string) => rings.get(companyId) ?? null;
  const prisma = {
    shdKeyring: {
      findUnique: jest.fn(({ where }: { where: { companyId: string } }) =>
        Promise.resolve(find(where.companyId)),
      ),
      create: jest.fn(
        ({
          data,
        }: {
          data: {
            companyId: string;
            kdf: string;
            kdfSalt: string;
            kdfParams: unknown;
            currentVersion: number;
            keys: {
              create: Omit<
                Row,
                'id' | 'keyringId' | 'createdAt' | 'retiredAt'
              >[];
            };
          };
        }) => {
          const now = new Date();
          const id = `ring-${++seq}`;
          const ring: Keyring = {
            id,
            companyId: data.companyId,
            kdf: data.kdf,
            kdfSalt: data.kdfSalt,
            kdfParams: data.kdfParams,
            currentVersion: data.currentVersion,
            createdAt: now,
            updatedAt: now,
            keys: data.keys.create.map((k) => ({
              ...k,
              id: `key-${++seq}`,
              keyringId: id,
              createdAt: now,
              retiredAt: null,
            })),
          };
          rings.set(data.companyId, ring);
          return Promise.resolve(ring);
        },
      ),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<Keyring>;
        }) => {
          for (const ring of rings.values()) {
            if (ring.id === where.id) Object.assign(ring, data);
          }
          return Promise.resolve(null);
        },
      ),
    },
    shdKey: {
      findFirst: jest.fn(
        ({
          where,
        }: {
          where: { id: string; keyring: { companyId: string } };
        }) => {
          const ring = find(where.keyring.companyId);
          return Promise.resolve(
            ring?.keys.find((k) => k.id === where.id) ?? null,
          );
        },
      ),
      update: jest.fn(
        ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
          for (const ring of rings.values()) {
            const key = ring.keys.find((k) => k.id === where.id);
            if (key) Object.assign(key, data);
          }
          return Promise.resolve(null);
        },
      ),
    },
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  return { prisma: prisma as unknown as PrismaService, mocks: prisma, rings };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const PASS = 'phrase admin très longue';
const PASS2 = 'nouvelle phrase très longue';
const COMPANY = '11111111-1111-1111-1111-111111111111';

describe('ShieldKeyringService', () => {
  const engine = new ShieldCryptoEngine();
  let fake: ReturnType<typeof fakePrisma>;
  let service: ShieldKeyringService;

  beforeEach(() => {
    fake = fakePrisma();
    service = new ShieldKeyringService(fake.prisma, engine);
  });

  it('bootstrap crée KEK + SIGNING et déverrouille la session', async () => {
    const status = await service.bootstrap({
      companyId: COMPANY,
      passphrase: PASS,
      actorUserId: 'user-1',
    });
    expect(status.configured).toBe(true);
    expect(status.unlocked).toBe(true);
    expect(status.currentVersion).toBe(1);
    expect(status.keys.map((k) => k.kind).sort()).toEqual([
      ShdKeyKind.KEK,
      ShdKeyKind.SIGNING,
    ]);
    expect(status.signingPublicKey).toContain('BEGIN PUBLIC KEY');
    expect(status.unlockExpiresAt).not.toBeNull();

    const ring = fake.rings.get(COMPANY);
    expect(ring?.keys.every((k) => k.status === ShdKeyStatus.ACTIVE)).toBe(
      true,
    );
    expect(ring?.kdf).toBe('argon2id');
  });

  it('refuse un second bootstrap', async () => {
    await service.bootstrap({
      companyId: COMPANY,
      passphrase: PASS,
      actorUserId: 'user-1',
    });
    await expect(
      service.bootstrap({
        companyId: COMPANY,
        passphrase: PASS,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('SHIELD.KEYRING_EXISTS');
  });

  it('verrouille puis rouvre avec la bonne phrase', async () => {
    await service.bootstrap({
      companyId: COMPANY,
      passphrase: PASS,
      actorUserId: 'user-1',
    });
    const locked = await service.lock(COMPANY);
    expect(locked.unlocked).toBe(false);

    await expect(
      service.unlock({
        companyId: COMPANY,
        passphrase: 'mauvaise phrase très longue',
        userId: 'user-1',
      }),
    ).rejects.toThrow('SHIELD.KEYRING_INVALID_PASSPHRASE');

    const reopened = await service.unlock({
      companyId: COMPANY,
      passphrase: PASS,
      userId: 'user-1',
    });
    expect(reopened.unlocked).toBe(true);
  });

  it('enveloppe et déchiffre une DEK fichier', async () => {
    await service.bootstrap({
      companyId: COMPANY,
      passphrase: PASS,
      actorUserId: 'user-1',
    });
    const issued = await service.issueFileKey(COMPANY);
    expect(issued.dek).toHaveLength(32);
    expect(issued.keyId).toBe(fake.rings.get(COMPANY)?.keys[0]?.id);

    const unwrapped = await service.unwrapFileKey({
      companyId: COMPANY,
      keyId: issued.keyId,
      wrapped: issued.wrapped,
    });
    expect(unwrapped.toString('hex')).toBe(issued.dek.toString('hex'));

    await service.lock(COMPANY);
    await expect(service.issueFileKey(COMPANY)).rejects.toThrow(
      'SHIELD.KEYRING_LOCKED',
    );
  });

  describe.each(['issue', 'unwrap'] as const)(
    '%s pendant Prisma',
    (operation) => {
      it.each(['unlock', 'lock', 'expiration'] as const)(
        'revérifie la session après %s concurrent',
        async (event) => {
          await service.bootstrap({
            companyId: COMPANY,
            passphrase: PASS,
            actorUserId: 'user-1',
          });
          const issued = await service.issueFileKey(COMPANY);
          const ring = fake.rings.get(COMPANY)!;
          const ringQuery = deferred<Keyring | null>();
          const keyQuery = deferred<Row | null>();
          if (operation === 'issue') {
            fake.mocks.shdKeyring.findUnique.mockImplementationOnce(
              () => ringQuery.promise,
            );
          } else {
            fake.mocks.shdKey.findFirst.mockImplementationOnce(
              () => keyQuery.promise,
            );
          }
          const pending =
            operation === 'issue'
              ? service.issueFileKey(COMPANY)
              : service.unwrapFileKey({ companyId: COMPANY, ...issued });
          let clock: jest.SpyInstance | undefined;
          try {
            if (event === 'unlock') {
              await service.unlock({
                companyId: COMPANY,
                passphrase: PASS,
                userId: 'user-2',
              });
            } else if (event === 'lock') {
              await service.lock(COMPANY);
            } else {
              clock = jest
                .spyOn(Date, 'now')
                .mockReturnValue(Date.now() + KEYRING_UNLOCK_TTL_MS);
            }
            ringQuery.resolve(ring);
            keyQuery.resolve(ring.keys.find((key) => key.id === issued.keyId)!);
            if (event === 'unlock') {
              const result = await pending;
              if (Buffer.isBuffer(result)) {
                expect(result.equals(issued.dek)).toBe(true);
              } else {
                const dek = await service.unwrapFileKey({
                  companyId: COMPANY,
                  ...result,
                });
                expect(dek.equals(result.dek)).toBe(true);
              }
            } else {
              await expect(pending).rejects.toThrow('SHIELD.KEYRING_LOCKED');
            }
          } finally {
            clock?.mockRestore();
          }
        },
      );
    },
  );

  it('change la phrase sans toucher aux DEK existantes', async () => {
    await service.bootstrap({
      companyId: COMPANY,
      passphrase: PASS,
      actorUserId: 'user-1',
    });
    const issued = await service.issueFileKey(COMPANY);

    await service.changePassphrase({
      companyId: COMPANY,
      currentPassphrase: PASS,
      nextPassphrase: PASS2,
      userId: 'user-1',
    });
    await service.lock(COMPANY);

    await expect(
      service.unlock({
        companyId: COMPANY,
        passphrase: PASS,
        userId: 'user-1',
      }),
    ).rejects.toThrow('SHIELD.KEYRING_INVALID_PASSPHRASE');

    const status = await service.unlock({
      companyId: COMPANY,
      passphrase: PASS2,
      userId: 'user-1',
    });
    expect(status.unlocked).toBe(true);

    const unwrapped = await service.unwrapFileKey({
      companyId: COMPANY,
      keyId: issued.keyId,
      wrapped: issued.wrapped,
    });
    expect(unwrapped.equals(issued.dek)).toBe(true);
  });

  it('expose la clé privée Ed25519 déverrouillée', async () => {
    await service.bootstrap({
      companyId: COMPANY,
      passphrase: PASS,
      actorUserId: 'user-1',
    });
    const pem = await service.signingPrivateKey(COMPANY);
    expect(pem).toContain('BEGIN PRIVATE KEY');
    const key = await service.signingKeyObject(COMPANY);
    expect(key.asymmetricKeyType).toBe('ed25519');
  });
});

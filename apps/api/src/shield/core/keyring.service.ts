import { Injectable } from '@nestjs/common';
import { ShdKeyKind, ShdKeyStatus } from '@prisma/client';
import { createPrivateKey } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DEFAULT_KDF_PARAMS,
  SHIELD_DEK_BYTES,
  ShieldCryptoEngine,
  type ShieldKdfParams,
  type WrappedKeyMaterial,
} from './crypto-engine.service';

export const KEYRING_UNLOCK_TTL_MS = 15 * 60 * 1000;

type UnlockSession = {
  master: Buffer;
  expiresAt: number;
  userId: string;
};

export type ShieldKeyringStatus = {
  configured: boolean;
  currentVersion: number;
  unlocked: boolean;
  unlockExpiresAt: string | null;
  signingPublicKey: string | null;
  keys: {
    kind: ShdKeyKind;
    version: number;
    status: ShdKeyStatus;
    algorithm: string;
    hasPublicKey: boolean;
    createdAt: string;
    retiredAt: string | null;
  }[];
};

export type IssuedFileKey = {
  keyId: string;
  dek: Buffer;
  wrapped: WrappedKeyMaterial;
};

/**
 * Keyring SHIELD : clé maître aléatoire enveloppée par une clé dérivée
 * Argon2id de la phrase admin. Les DEK fichiers sont enveloppés par la clé
 * maître. Le déverrouillage vit en mémoire avec expiration.
 */
@Injectable()
export class ShieldKeyringService {
  private readonly sessions = new Map<string, UnlockSession>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: ShieldCryptoEngine,
  ) {}

  async bootstrap(input: {
    companyId: string;
    passphrase: string;
    actorUserId: string;
  }): Promise<ShieldKeyringStatus> {
    const existing = await this.prisma.shdKeyring.findUnique({
      where: { companyId: input.companyId },
      select: { id: true },
    });
    if (existing) throw new Error('SHIELD.KEYRING_EXISTS');

    const salt = this.crypto.generateSalt();
    const kdfParams = DEFAULT_KDF_PARAMS;
    const passwordKey = await this.crypto.deriveKek(
      input.passphrase,
      salt,
      kdfParams,
    );
    const master = this.crypto.generateDek();
    const wrappedKek = this.crypto.wrapKey(passwordKey, master);
    const signing = this.crypto.generateSigningKeyPair();
    const signingPem = signing.privateKey.export({
      type: 'pkcs8',
      format: 'pem',
    });
    const wrappedSigning = this.crypto.wrapKey(
      master,
      Buffer.from(signingPem as string, 'utf8'),
    );

    const keyring = await this.prisma.shdKeyring.create({
      data: {
        companyId: input.companyId,
        kdf: 'argon2id',
        kdfSalt: salt.toString('base64'),
        kdfParams,
        currentVersion: 1,
        keys: {
          create: [
            {
              kind: ShdKeyKind.KEK,
              version: 1,
              status: ShdKeyStatus.ACTIVE,
              algorithm: 'aes-256-gcm',
              wrappedKey: wrappedKek.wrappedKey,
              wrapIv: wrappedKek.wrapIv,
              wrapTag: wrappedKek.wrapTag,
            },
            {
              kind: ShdKeyKind.SIGNING,
              version: 1,
              status: ShdKeyStatus.ACTIVE,
              algorithm: 'ed25519',
              publicKey: signing.publicKeyPem,
              wrappedKey: wrappedSigning.wrappedKey,
              wrapIv: wrappedSigning.wrapIv,
              wrapTag: wrappedSigning.wrapTag,
            },
          ],
        },
      },
      include: { keys: true },
    });

    passwordKey.fill(0);
    this.putSession(input.companyId, master, input.actorUserId);
    return this.toStatus(keyring, input.companyId);
  }

  async unlock(input: {
    companyId: string;
    passphrase: string;
    userId: string;
  }): Promise<ShieldKeyringStatus> {
    const keyring = await this.prisma.shdKeyring.findUnique({
      where: { companyId: input.companyId },
      include: { keys: true },
    });
    if (!keyring) throw new Error('SHIELD.KEYRING_NOT_CONFIGURED');
    const kek = keyring.keys
      .filter(
        (k) => k.kind === ShdKeyKind.KEK && k.status === ShdKeyStatus.ACTIVE,
      )
      .sort((a, b) => b.version - a.version)[0];
    if (!kek) throw new Error('SHIELD.KEYRING_KEK_MISSING');

    let master: Buffer;
    try {
      const passwordKey = await this.crypto.deriveKek(
        input.passphrase,
        Buffer.from(keyring.kdfSalt, 'base64'),
        this.kdfParams(keyring.kdfParams),
      );
      master = this.crypto.unwrapKey(passwordKey, {
        wrappedKey: kek.wrappedKey,
        wrapIv: kek.wrapIv,
        wrapTag: kek.wrapTag,
      });
      passwordKey.fill(0);
    } catch {
      throw new Error('SHIELD.KEYRING_INVALID_PASSPHRASE');
    }
    this.putSession(input.companyId, master, input.userId);
    return this.toStatus(keyring, input.companyId);
  }

  async lock(companyId: string): Promise<ShieldKeyringStatus> {
    this.sessions.get(companyId)?.master.fill(0);
    this.sessions.delete(companyId);
    return this.status(companyId);
  }

  async status(companyId: string): Promise<ShieldKeyringStatus> {
    const keyring = await this.prisma.shdKeyring.findUnique({
      where: { companyId },
      include: { keys: { orderBy: [{ kind: 'asc' }, { version: 'desc' }] } },
    });
    if (!keyring) {
      return {
        configured: false,
        currentVersion: 0,
        unlocked: false,
        unlockExpiresAt: null,
        signingPublicKey: null,
        keys: [],
      };
    }
    return this.toStatus(keyring, companyId);
  }

  requireMaster(companyId: string): Buffer {
    const session = this.sessions.get(companyId);
    if (!session || session.expiresAt <= Date.now()) {
      if (session) {
        session.master.fill(0);
        this.sessions.delete(companyId);
      }
      throw new Error('SHIELD.KEYRING_LOCKED');
    }
    return session.master;
  }

  /** DEK aléatoire pour un fichier, enveloppée par la clé maître active. */
  async issueFileKey(companyId: string): Promise<IssuedFileKey> {
    this.requireMaster(companyId);
    const keyring = await this.prisma.shdKeyring.findUnique({
      where: { companyId },
      include: { keys: true },
    });
    if (!keyring) throw new Error('SHIELD.KEYRING_NOT_CONFIGURED');
    const kek = keyring.keys
      .filter(
        (k) => k.kind === ShdKeyKind.KEK && k.status === ShdKeyStatus.ACTIVE,
      )
      .sort((a, b) => b.version - a.version)[0];
    if (!kek) throw new Error('SHIELD.KEYRING_KEK_MISSING');
    const dek = this.crypto.generateDek();
    if (dek.length !== SHIELD_DEK_BYTES) {
      throw new Error('SHIELD.DEK_INVALID');
    }
    return {
      keyId: kek.id,
      dek,
      wrapped: this.crypto.wrapKey(this.requireMaster(companyId), dek),
    };
  }

  /** Déchiffre une DEK de fichier via la KEK référencée par ShdFileKey. */
  async unwrapFileKey(input: {
    companyId: string;
    keyId: string;
    wrapped: WrappedKeyMaterial;
  }): Promise<Buffer> {
    this.requireMaster(input.companyId);
    const key = await this.prisma.shdKey.findFirst({
      where: {
        id: input.keyId,
        keyring: { companyId: input.companyId },
        kind: ShdKeyKind.KEK,
      },
      select: { id: true },
    });
    if (!key) throw new Error('SHIELD.KEYRING_KEY_NOT_FOUND');
    return this.crypto.unwrapKey(
      this.requireMaster(input.companyId),
      input.wrapped,
    );
  }

  async signingPrivateKey(companyId: string): Promise<string | null> {
    const keyring = await this.prisma.shdKeyring.findUnique({
      where: { companyId },
      include: { keys: true },
    });
    const signing = keyring?.keys.find(
      (k) => k.kind === ShdKeyKind.SIGNING && k.status === ShdKeyStatus.ACTIVE,
    );
    if (!signing) return null;
    const master = this.requireMaster(companyId);
    const pem = this.crypto.unwrapKey(master, {
      wrappedKey: signing.wrappedKey,
      wrapIv: signing.wrapIv,
      wrapTag: signing.wrapTag,
    });
    return pem.toString('utf8');
  }

  async signingPublicKey(companyId: string): Promise<string | null> {
    return (await this.activeSigningKey(companyId))?.publicKey ?? null;
  }

  async activeSigningKey(
    companyId: string,
  ): Promise<{ id: string; publicKey: string | null } | null> {
    const keyring = await this.prisma.shdKeyring.findUnique({
      where: { companyId },
      include: { keys: true },
    });
    const signing = keyring?.keys.find(
      (k) => k.kind === ShdKeyKind.SIGNING && k.status === ShdKeyStatus.ACTIVE,
    );
    return signing ? { id: signing.id, publicKey: signing.publicKey } : null;
  }

  async signingKeyObject(
    companyId: string,
  ): Promise<ReturnType<typeof createPrivateKey>> {
    const pem = await this.signingPrivateKey(companyId);
    if (!pem) throw new Error('SHIELD.KEYRING_SIGNING_MISSING');
    return createPrivateKey(pem);
  }

  /** Change la phrase admin : seule l'enveloppe de la KEK est réécrite. */
  async changePassphrase(input: {
    companyId: string;
    currentPassphrase: string;
    nextPassphrase: string;
    userId: string;
  }): Promise<void> {
    const keyring = await this.prisma.shdKeyring.findUnique({
      where: { companyId: input.companyId },
      include: { keys: true },
    });
    if (!keyring) throw new Error('SHIELD.KEYRING_NOT_CONFIGURED');
    const kek = keyring.keys.find(
      (k) => k.kind === ShdKeyKind.KEK && k.status === ShdKeyStatus.ACTIVE,
    );
    if (!kek) throw new Error('SHIELD.KEYRING_KEK_MISSING');

    let master: Buffer;
    try {
      const currentKey = await this.crypto.deriveKek(
        input.currentPassphrase,
        Buffer.from(keyring.kdfSalt, 'base64'),
        this.kdfParams(keyring.kdfParams),
      );
      master = this.crypto.unwrapKey(currentKey, {
        wrappedKey: kek.wrappedKey,
        wrapIv: kek.wrapIv,
        wrapTag: kek.wrapTag,
      });
      currentKey.fill(0);
    } catch {
      throw new Error('SHIELD.KEYRING_INVALID_PASSPHRASE');
    }

    const salt = this.crypto.generateSalt();
    const nextKey = await this.crypto.deriveKek(
      input.nextPassphrase,
      salt,
      DEFAULT_KDF_PARAMS,
    );
    const rewrapped = this.crypto.wrapKey(nextKey, master);
    await this.prisma.$transaction([
      this.prisma.shdKeyring.update({
        where: { id: keyring.id },
        data: {
          kdfSalt: salt.toString('base64'),
          kdfParams: DEFAULT_KDF_PARAMS,
        },
      }),
      this.prisma.shdKey.update({
        where: { id: kek.id },
        data: {
          wrappedKey: rewrapped.wrappedKey,
          wrapIv: rewrapped.wrapIv,
          wrapTag: rewrapped.wrapTag,
        },
      }),
    ]);
    nextKey.fill(0);
    this.putSession(input.companyId, master, input.userId);
  }

  private putSession(companyId: string, master: Buffer, userId: string) {
    this.sessions.get(companyId)?.master.fill(0);
    this.sessions.set(companyId, {
      master,
      expiresAt: Date.now() + KEYRING_UNLOCK_TTL_MS,
      userId,
    });
  }

  private kdfParams(raw: unknown): ShieldKdfParams {
    const value = (raw ?? {}) as Partial<ShieldKdfParams>;
    return {
      timeCost: value.timeCost ?? DEFAULT_KDF_PARAMS.timeCost,
      memoryCost: value.memoryCost ?? DEFAULT_KDF_PARAMS.memoryCost,
      parallelism: value.parallelism ?? DEFAULT_KDF_PARAMS.parallelism,
      hashLength: value.hashLength ?? DEFAULT_KDF_PARAMS.hashLength,
    };
  }

  private toStatus(
    keyring: {
      currentVersion: number;
      keys: {
        kind: ShdKeyKind;
        version: number;
        status: ShdKeyStatus;
        algorithm: string;
        publicKey: string | null;
        createdAt: Date;
        retiredAt: Date | null;
      }[];
    },
    companyId: string,
  ): ShieldKeyringStatus {
    const session = this.sessions.get(companyId);
    const unlocked = Boolean(session && session.expiresAt > Date.now());
    const signing = keyring.keys.find(
      (k) => k.kind === ShdKeyKind.SIGNING && k.status === ShdKeyStatus.ACTIVE,
    );
    return {
      configured: true,
      currentVersion: keyring.currentVersion,
      unlocked,
      unlockExpiresAt: unlocked
        ? new Date(session!.expiresAt).toISOString()
        : null,
      signingPublicKey: signing?.publicKey ?? null,
      keys: keyring.keys.map((k) => ({
        kind: k.kind,
        version: k.version,
        status: k.status,
        algorithm: k.algorithm,
        hasPublicKey: Boolean(k.publicKey),
        createdAt: k.createdAt.toISOString(),
        retiredAt: k.retiredAt ? k.retiredAt.toISOString() : null,
      })),
    };
  }
}

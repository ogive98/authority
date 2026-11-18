import { Injectable } from '@nestjs/common';
import { ShdKeyKind, ShdKeyStatus } from '@prisma/client';
import { createPrivateKey, randomBytes } from 'node:crypto';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DEFAULT_KDF_PARAMS,
  SHIELD_DEK_BYTES,
  ShieldCryptoEngine,
  type ShieldKdfParams,
  type WrappedKeyMaterial,
} from './crypto-engine.service';

export const KEYRING_UNLOCK_TTL_MS = 15 * 60 * 1000;

const KEY_AUDIT = {
  bootstrapped: 'shield.keys.bootstrap',
  unlocked: 'shield.keys.unlock',
  locked: 'shield.keys.lock',
  passphrase: 'shield.keys.passphrase',
  rotated: 'shield.keys.rotate',
  recoveryCreated: 'shield.keys.recovery.create',
  recovered: 'shield.keys.recover',
} as const;
const KEY_AUDIT_ENTITY = 'shd_keyring';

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

export type KeyringSessionView = {
  userId: string;
  unlocked: boolean;
  expiresAt: string;
  expiresInSeconds: number;
};

export type RecoveryKeyIssue = {
  /** Code de récupération affiché une seule fois — jamais stocké en clair. */
  code: string;
  version: number;
  createdAt: string;
};

type KeyringRow = {
  id: string;
  kind: ShdKeyKind;
  version: number;
  status: ShdKeyStatus;
  wrappedKey: string;
  wrapIv: string;
  wrapTag: string;
};

function generateRecoveryCode(): string {
  const hex = randomBytes(16).toString('hex').toUpperCase();
  return hex.match(/.{4}/g)!.join('-');
}

function normalizeRecoveryCode(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

/**
 * Keyring SHIELD : clé maître aléatoire enveloppée par une clé dérivée
 * Argon2id de la phrase admin. Les DEK fichiers sont enveloppés par la clé
 * maître. Le déverrouillage vit en mémoire avec expiration.
 */
@Injectable()
export class ShieldKeyringService {
  private readonly unlockSessions = new Map<string, UnlockSession>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: ShieldCryptoEngine,
    private readonly audit: AuditService,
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
    await this.recordEvent({
      companyId: input.companyId,
      actorUserId: input.actorUserId,
      action: KEY_AUDIT.bootstrapped,
      entityId: keyring.id,
      afterJson: { currentVersion: keyring.currentVersion },
    });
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
    await this.recordEvent({
      companyId: input.companyId,
      actorUserId: input.userId,
      action: KEY_AUDIT.unlocked,
      entityId: keyring.id,
      afterJson: { expiresInSeconds: KEYRING_UNLOCK_TTL_MS / 1000 },
    });
    return this.toStatus(keyring, input.companyId);
  }

  async lock(
    companyId: string,
    actorUserId?: string,
  ): Promise<ShieldKeyringStatus> {
    const hadSession = this.unlockSessions.has(companyId);
    this.unlockSessions.get(companyId)?.master.fill(0);
    this.unlockSessions.delete(companyId);
    if (hadSession) {
      await this.recordEvent({
        companyId,
        actorUserId,
        action: KEY_AUDIT.locked,
      });
    }
    return this.status(companyId);
  }

  sessions(companyId: string): KeyringSessionView[] {
    const session = this.unlockSessions.get(companyId);
    if (!session) {
      return [];
    }
    const remaining = session.expiresAt - Date.now();
    if (remaining <= 0) {
      session.master.fill(0);
      this.unlockSessions.delete(companyId);
      return [];
    }
    return [
      {
        userId: session.userId,
        unlocked: true,
        expiresAt: new Date(session.expiresAt).toISOString(),
        expiresInSeconds: Math.ceil(remaining / 1000),
      },
    ];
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
    const session = this.unlockSessions.get(companyId);
    if (!session || session.expiresAt <= Date.now()) {
      if (session) {
        session.master.fill(0);
        this.unlockSessions.delete(companyId);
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
    await this.recordEvent({
      companyId: input.companyId,
      actorUserId: input.userId,
      action: KEY_AUDIT.passphrase,
      entityId: keyring.id,
    });
  }

  /**
   * Rotation : nouvelle enveloppe KEK (même phrase, sel neuf) + nouvelle paire
   * Ed25519. Les anciennes clés passent RETIRED mais restent en base pour
   * vérifier les conteneurs signés avant rotation.
   */
  async rotateKeys(input: {
    companyId: string;
    passphrase: string;
    actorUserId: string;
  }): Promise<ShieldKeyringStatus> {
    const keyring = await this.prisma.shdKeyring.findUnique({
      where: { companyId: input.companyId },
      include: { keys: true },
    });
    if (!keyring) throw new Error('SHIELD.KEYRING_NOT_CONFIGURED');
    const kek = this.latestActive(keyring.keys, ShdKeyKind.KEK);
    if (!kek) throw new Error('SHIELD.KEYRING_KEK_MISSING');

    let master: Buffer;
    try {
      const currentKey = await this.crypto.deriveKek(
        input.passphrase,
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
      input.passphrase,
      salt,
      DEFAULT_KDF_PARAMS,
    );
    const rewrapped = this.crypto.wrapKey(nextKey, master);
    nextKey.fill(0);

    const signing = this.crypto.generateSigningKeyPair();
    const signingPem = signing.privateKey.export({
      type: 'pkcs8',
      format: 'pem',
    });
    const wrappedSigning = this.crypto.wrapKey(
      master,
      Buffer.from(signingPem as string, 'utf8'),
    );

    const kekVersion = this.maxVersion(keyring.keys, ShdKeyKind.KEK) + 1;
    const signingVersion =
      this.maxVersion(keyring.keys, ShdKeyKind.SIGNING) + 1;
    const nextVersion = keyring.currentVersion + 1;
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.shdKey.updateMany({
        where: {
          keyringId: keyring.id,
          kind: { in: [ShdKeyKind.KEK, ShdKeyKind.SIGNING] },
          status: ShdKeyStatus.ACTIVE,
        },
        data: { status: ShdKeyStatus.RETIRED, retiredAt: now },
      });
      await tx.shdKey.create({
        data: {
          keyringId: keyring.id,
          kind: ShdKeyKind.KEK,
          version: kekVersion,
          status: ShdKeyStatus.ACTIVE,
          algorithm: 'aes-256-gcm',
          wrappedKey: rewrapped.wrappedKey,
          wrapIv: rewrapped.wrapIv,
          wrapTag: rewrapped.wrapTag,
        },
      });
      await tx.shdKey.create({
        data: {
          keyringId: keyring.id,
          kind: ShdKeyKind.SIGNING,
          version: signingVersion,
          status: ShdKeyStatus.ACTIVE,
          algorithm: 'ed25519',
          publicKey: signing.publicKeyPem,
          wrappedKey: wrappedSigning.wrappedKey,
          wrapIv: wrappedSigning.wrapIv,
          wrapTag: wrappedSigning.wrapTag,
        },
      });
      await tx.shdKeyring.update({
        where: { id: keyring.id },
        data: {
          kdfSalt: salt.toString('base64'),
          kdfParams: DEFAULT_KDF_PARAMS,
          currentVersion: nextVersion,
        },
      });
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: KEY_AUDIT.rotated,
        entityType: KEY_AUDIT_ENTITY,
        entityId: keyring.id,
        afterJson: { currentVersion: nextVersion, kekVersion, signingVersion },
      });
    });

    this.putSession(input.companyId, master, input.actorUserId);
    return this.status(input.companyId);
  }

  /**
   * Crée (ou remplace) la clé de récupération : le code affiché une fois
   * enveloppe la clé maître. Nécessite un keyring déverrouillé.
   */
  async createRecoveryKey(input: {
    companyId: string;
    actorUserId: string;
  }): Promise<RecoveryKeyIssue> {
    const master = this.requireMaster(input.companyId);
    const keyring = await this.prisma.shdKeyring.findUnique({
      where: { companyId: input.companyId },
      include: { keys: true },
    });
    if (!keyring) throw new Error('SHIELD.KEYRING_NOT_CONFIGURED');

    const code = generateRecoveryCode();
    const codeKey = await this.crypto.deriveKek(
      normalizeRecoveryCode(code),
      Buffer.from(keyring.kdfSalt, 'base64'),
      this.kdfParams(keyring.kdfParams),
    );
    const wrapped = this.crypto.wrapKey(codeKey, master);
    codeKey.fill(0);

    const version = this.maxVersion(keyring.keys, ShdKeyKind.RECOVERY) + 1;
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.shdKey.updateMany({
        where: {
          keyringId: keyring.id,
          kind: ShdKeyKind.RECOVERY,
          status: ShdKeyStatus.ACTIVE,
        },
        data: { status: ShdKeyStatus.RETIRED, retiredAt: now },
      });
      await tx.shdKey.create({
        data: {
          keyringId: keyring.id,
          kind: ShdKeyKind.RECOVERY,
          version,
          status: ShdKeyStatus.ACTIVE,
          algorithm: 'argon2id-recovery',
          wrappedKey: wrapped.wrappedKey,
          wrapIv: wrapped.wrapIv,
          wrapTag: wrapped.wrapTag,
        },
      });
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: KEY_AUDIT.recoveryCreated,
        entityType: KEY_AUDIT_ENTITY,
        entityId: keyring.id,
        afterJson: { recoveryVersion: version },
      });
    });

    return { code, version, createdAt: now.toISOString() };
  }

  /** Récupération contrôlée : code de récupération + nouvelle phrase admin. */
  async recover(input: {
    companyId: string;
    code: string;
    nextPassphrase: string;
    userId: string;
  }): Promise<ShieldKeyringStatus> {
    const keyring = await this.prisma.shdKeyring.findUnique({
      where: { companyId: input.companyId },
      include: { keys: true },
    });
    if (!keyring) throw new Error('SHIELD.KEYRING_NOT_CONFIGURED');
    const recovery = this.latestActive(keyring.keys, ShdKeyKind.RECOVERY);
    if (!recovery) throw new Error('SHIELD.KEYRING_RECOVERY_MISSING');
    const kek = this.latestActive(keyring.keys, ShdKeyKind.KEK);
    if (!kek) throw new Error('SHIELD.KEYRING_KEK_MISSING');

    let master: Buffer;
    try {
      const codeKey = await this.crypto.deriveKek(
        normalizeRecoveryCode(input.code),
        Buffer.from(keyring.kdfSalt, 'base64'),
        this.kdfParams(keyring.kdfParams),
      );
      master = this.crypto.unwrapKey(codeKey, {
        wrappedKey: recovery.wrappedKey,
        wrapIv: recovery.wrapIv,
        wrapTag: recovery.wrapTag,
      });
      codeKey.fill(0);
    } catch {
      throw new Error('SHIELD.KEYRING_INVALID_RECOVERY');
    }

    const salt = this.crypto.generateSalt();
    const nextKey = await this.crypto.deriveKek(
      input.nextPassphrase,
      salt,
      DEFAULT_KDF_PARAMS,
    );
    const rewrapped = this.crypto.wrapKey(nextKey, master);
    nextKey.fill(0);

    await this.prisma.$transaction(async (tx) => {
      await tx.shdKeyring.update({
        where: { id: keyring.id },
        data: {
          kdfSalt: salt.toString('base64'),
          kdfParams: DEFAULT_KDF_PARAMS,
        },
      });
      await tx.shdKey.update({
        where: { id: kek.id },
        data: {
          wrappedKey: rewrapped.wrappedKey,
          wrapIv: rewrapped.wrapIv,
          wrapTag: rewrapped.wrapTag,
        },
      });
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.userId,
        action: KEY_AUDIT.recovered,
        entityType: KEY_AUDIT_ENTITY,
        entityId: keyring.id,
        afterJson: { recoveryVersion: recovery.version },
      });
    });

    this.putSession(input.companyId, master, input.userId);
    return this.status(input.companyId);
  }

  private latestActive(
    keys: { kind: ShdKeyKind; version: number; status: ShdKeyStatus }[],
    kind: ShdKeyKind,
  ): KeyringRow | null {
    return (
      (keys as KeyringRow[])
        .filter((k) => k.kind === kind && k.status === ShdKeyStatus.ACTIVE)
        .sort((a, b) => b.version - a.version)[0] ?? null
    );
  }

  private maxVersion(
    keys: { kind: ShdKeyKind; version: number }[],
    kind: ShdKeyKind,
  ): number {
    return keys
      .filter((k) => k.kind === kind)
      .reduce((max, k) => Math.max(max, k.version), 0);
  }

  private async recordEvent(input: {
    companyId: string;
    actorUserId?: string;
    action: string;
    entityId?: string;
    afterJson?: Record<string, string | number | boolean>;
  }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: input.action,
        entityType: KEY_AUDIT_ENTITY,
        entityId: input.entityId,
        afterJson: input.afterJson,
      });
    });
  }

  private putSession(companyId: string, master: Buffer, userId: string) {
    this.unlockSessions.get(companyId)?.master.fill(0);
    this.unlockSessions.set(companyId, {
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
    const session = this.unlockSessions.get(companyId);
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

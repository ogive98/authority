import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { MinioService } from '../../platform/minio.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ShieldCryptoEngine } from '../core/crypto-engine.service';
import { ShieldKeyringService } from '../core/keyring.service';
import { sha256Hex, decodeVaultContainer } from '../core/vault-format';

export const SHIELD_VAULT_MIME = 'application/vnd.authority.authvault';
const SHIELD_AUDIT = {
  encrypted: 'shield.vault.encrypt',
  decrypted: 'shield.vault.decrypt',
  verified: 'shield.vault.verify',
  exported: 'shield.vault.export',
  externalOpen: 'shield.vault.open',
} as const;
const ENTITY = 'shd_vault_item';

const MIME_EXTENSIONS: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/zip': '.zip',
};

function extensionForMime(mime: string): string {
  return MIME_EXTENSIONS[mime] ?? '';
}

export type VaultItemView = {
  id: string;
  coreFileId: string;
  documentId: string | null;
  documentTitle: string | null;
  category: string;
  status: string;
  mime: string | null;
  plaintextSize: string;
  ciphertextSize: string;
  plaintextSha256: string;
  ciphertextSha384: string;
  signed: boolean;
  signatureKeyId: string | null;
  createdAt: string;
};

export type VaultVerifyResult = {
  id: string;
  verified: true;
  status: 'VERIFIED';
  signed: boolean;
  plaintextSha256: string;
  ciphertextSha384: string;
  checkedAt: string;
};

export function vaultObjectKey(companyId: string, itemId: string): string {
  return `companies/${companyId}/shield/vault/${itemId}.authvault`;
}

/** Coffre `.authvault` : chiffre un CoreFile existant sans supprimer l'original. */
@Injectable()
export class ShieldVaultService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly minio: MinioService,
    private readonly crypto: ShieldCryptoEngine,
    private readonly keyring: ShieldKeyringService,
    private readonly audit: AuditService,
  ) {}

  async list(companyId: string, limit = 50): Promise<VaultItemView[]> {
    const take = Math.max(1, Math.min(100, Math.trunc(limit)));
    const items = await this.prisma.shdVaultItem.findMany({
      where: { companyId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take,
    });
    if (items.length === 0) return [];
    const files = await this.prisma.coreFile.findMany({
      where: {
        companyId,
        id: { in: items.map((i) => i.coreFileId) },
        deletedAt: null,
      },
      select: { id: true, mime: true },
    });
    const mimeByFile = new Map(files.map((f) => [f.id, f.mime]));
    const documentIds = items
      .map((i) => i.documentId)
      .filter((id): id is string => Boolean(id));
    const documents =
      documentIds.length > 0
        ? await this.prisma.docDocument.findMany({
            where: { companyId, id: { in: documentIds } },
            select: { id: true, title: true },
          })
        : [];
    const titleByDocument = new Map(documents.map((d) => [d.id, d.title]));
    return items.map((item) =>
      this.toView(
        item,
        mimeByFile.get(item.coreFileId) ?? null,
        item.documentId ? (titleByDocument.get(item.documentId) ?? null) : null,
      ),
    );
  }

  async encrypt(input: {
    companyId: string;
    coreFileId: string;
    documentId?: string;
    category?: string;
    actorUserId: string;
    correlationId?: string;
  }): Promise<VaultItemView> {
    const file = await this.prisma.coreFile.findFirst({
      where: {
        id: input.coreFileId,
        companyId: input.companyId,
        deletedAt: null,
      },
      select: { id: true, key: true, mime: true },
    });
    if (!file) throw new Error('SHIELD.FILE_MISSING');

    const existing = await this.prisma.shdVaultItem.findUnique({
      where: {
        companyId_coreFileId: {
          companyId: input.companyId,
          coreFileId: input.coreFileId,
        },
      },
      select: { id: true },
    });
    if (existing) throw new Error('SHIELD.VAULT_ALREADY_ENCRYPTED');

    let document: { id: string; title: string } | null = null;
    if (input.documentId) {
      const linked = await this.prisma.docDocument.findFirst({
        where: {
          id: input.documentId,
          companyId: input.companyId,
          deletedAt: null,
        },
        select: { id: true, title: true, coreFileId: true },
      });
      if (!linked || linked.coreFileId !== file.id) {
        throw new Error('SHIELD.DOCUMENT_MISMATCH');
      }
      document = { id: linked.id, title: linked.title };
    }

    const itemId = randomUUID();
    const category = input.category?.trim() || 'DOCUMENT';
    const plaintext = await this.minio.getObjectBuffer(file.key);
    const digest = sha256Hex(plaintext);
    const duplicate = await this.prisma.shdVaultItem.findFirst({
      where: {
        companyId: input.companyId,
        plaintextSha256: digest,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (duplicate) {
      plaintext.fill(0);
      throw new Error('SHIELD.VAULT_DUPLICATE_CONTENT');
    }

    const signing = await this.keyring.activeSigningKey(input.companyId);
    if (!signing) throw new Error('SHIELD.KEYRING_SIGNING_MISSING');
    const issued = await this.keyring.issueFileKey(input.companyId);
    const signingKey = await this.keyring.signingKeyObject(input.companyId);

    const encrypted = this.crypto.encryptVault({
      plaintext,
      dek: issued.dek,
      wrappedDek: issued.wrapped,
      signingPrivateKey: signingKey,
      header: {
        itemId,
        companyId: input.companyId,
        coreFileId: file.id,
        category,
        mime: file.mime,
        keyId: issued.keyId,
        signatureKeyId: signing.id,
      },
    });
    issued.dek.fill(0);
    plaintext.fill(0);

    await this.minio.putObject({
      key: vaultObjectKey(input.companyId, itemId),
      body: encrypted.container,
      mime: SHIELD_VAULT_MIME,
    });

    const item = await this.prisma.$transaction(async (tx) => {
      const created = await tx.shdVaultItem.create({
        data: {
          id: itemId,
          companyId: input.companyId,
          coreFileId: file.id,
          documentId: document?.id ?? null,
          category,
          formatVersion: 1,
          signatureKeyId: signing.id,
          plaintextSha256: encrypted.header.plaintextSha256,
          ciphertextSha384: encrypted.ciphertextSha384,
          plaintextSize: BigInt(plaintext.length),
          ciphertextSize: BigInt(encrypted.header.ciphertextSize),
          signature: this.signatureOf(encrypted.container),
          createdByUserId: input.actorUserId,
          fileKey: {
            create: {
              companyId: input.companyId,
              keyId: issued.keyId,
              wrappedDek: issued.wrapped.wrappedKey,
              wrapIv: issued.wrapped.wrapIv,
              wrapTag: issued.wrapped.wrapTag,
            },
          },
        },
      });
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: SHIELD_AUDIT.encrypted,
        entityType: ENTITY,
        entityId: created.id,
        afterJson: {
          coreFileId: file.id,
          documentId: document?.id ?? null,
          category,
          plaintextSha256: encrypted.header.plaintextSha256,
          ciphertextSha384: encrypted.ciphertextSha384,
          keyId: issued.keyId,
          signatureKeyId: signing.id,
        },
        correlationId: input.correlationId,
      });
      return created;
    });

    return this.toView(item, file.mime, document?.title ?? null);
  }

  async decrypt(input: {
    companyId: string;
    vaultItemId: string;
    actorUserId: string;
    correlationId?: string;
  }): Promise<{ buffer: Buffer; mime: string; item: VaultItemView }> {
    const item = await this.prisma.shdVaultItem.findFirst({
      where: {
        id: input.vaultItemId,
        companyId: input.companyId,
        deletedAt: null,
      },
      include: {
        signatureKey: { select: { publicKey: true } },
        fileKey: true,
      },
    });
    if (!item) throw new Error('SHIELD.VAULT_NOT_FOUND');
    if (item.status !== 'ENCRYPTED' && item.status !== 'VERIFIED') {
      throw new Error('SHIELD.VAULT_NOT_ENCRYPTED');
    }

    const container = await this.minio.getObjectBuffer(
      vaultObjectKey(input.companyId, item.id),
    );
    const master = this.keyring.requireMaster(input.companyId);
    const decoded = this.crypto.decryptVault(container, master, {
      signingPublicKey: item.signatureKey?.publicKey ?? undefined,
      requireSignature: Boolean(item.signatureKeyId || item.signature),
    });

    if (
      decoded.header.itemId !== item.id ||
      decoded.header.coreFileId !== item.coreFileId ||
      decoded.header.plaintextSha256 !== item.plaintextSha256
    ) {
      throw new Error('SHIELD.VAULT_METADATA_MISMATCH');
    }

    await this.prisma.$transaction(async (tx) => {
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: SHIELD_AUDIT.decrypted,
        entityType: ENTITY,
        entityId: item.id,
        afterJson: {
          coreFileId: item.coreFileId,
          keyId: item.fileKey?.keyId ?? null,
          plaintextSha256: item.plaintextSha256,
        },
        correlationId: input.correlationId,
      });
    });

    return {
      buffer: decoded.plaintext,
      mime: decoded.header.mime,
      item: this.toView(item, decoded.header.mime),
    };
  }

  async verify(input: {
    companyId: string;
    vaultItemId: string;
    actorUserId: string;
    correlationId?: string;
  }): Promise<VaultVerifyResult> {
    const item = await this.prisma.shdVaultItem.findFirst({
      where: {
        id: input.vaultItemId,
        companyId: input.companyId,
        deletedAt: null,
      },
      include: {
        signatureKey: { select: { publicKey: true } },
        fileKey: true,
      },
    });
    if (!item) throw new Error('SHIELD.VAULT_NOT_FOUND');
    if (item.status !== 'ENCRYPTED' && item.status !== 'VERIFIED') {
      throw new Error('SHIELD.VAULT_NOT_ENCRYPTED');
    }

    const container = await this.minio.getObjectBuffer(
      vaultObjectKey(input.companyId, item.id),
    );
    const master = this.keyring.requireMaster(input.companyId);
    const decoded = this.crypto.decryptVault(container, master, {
      signingPublicKey: item.signatureKey?.publicKey ?? undefined,
      requireSignature: Boolean(item.signatureKeyId || item.signature),
    });
    try {
      if (
        decoded.header.itemId !== item.id ||
        decoded.header.coreFileId !== item.coreFileId ||
        decoded.header.plaintextSha256 !== item.plaintextSha256
      ) {
        throw new Error('SHIELD.VAULT_METADATA_MISMATCH');
      }
    } finally {
      decoded.plaintext.fill(0);
    }

    const checkedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (item.status !== 'VERIFIED') {
        await tx.shdVaultItem.update({
          where: { id: item.id },
          data: { status: 'VERIFIED' },
        });
      }
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: SHIELD_AUDIT.verified,
        entityType: ENTITY,
        entityId: item.id,
        afterJson: {
          coreFileId: item.coreFileId,
          keyId: item.fileKey?.keyId ?? null,
          plaintextSha256: item.plaintextSha256,
          ciphertextSha384: item.ciphertextSha384,
        },
        correlationId: input.correlationId,
      });
    });

    return {
      id: item.id,
      verified: true,
      status: 'VERIFIED',
      signed: Boolean(item.signature),
      plaintextSha256: item.plaintextSha256,
      ciphertextSha384: item.ciphertextSha384,
      checkedAt: checkedAt.toISOString(),
    };
  }

  private signatureOf(container: Buffer): string | null {
    const length = container.readUInt8(container.length - 1);
    if (!length) return null;
    return container
      .subarray(container.length - 1 - length, container.length - 1)
      .toString('base64');
  }

  /** Exporte le conteneur `.authvault` brut (chiffré) pour sauvegarde ou transfert. */
  async exportContainer(input: {
    companyId: string;
    vaultItemId: string;
    actorUserId: string;
    correlationId?: string;
  }): Promise<{ buffer: Buffer; item: VaultItemView }> {
    const item = await this.prisma.shdVaultItem.findFirst({
      where: {
        id: input.vaultItemId,
        companyId: input.companyId,
        deletedAt: null,
      },
    });
    if (!item) throw new Error('SHIELD.VAULT_NOT_FOUND');
    if (item.status !== 'ENCRYPTED' && item.status !== 'VERIFIED') {
      throw new Error('SHIELD.VAULT_NOT_ENCRYPTED');
    }
    const buffer = await this.minio.getObjectBuffer(
      vaultObjectKey(input.companyId, item.id),
    );
    await this.prisma.$transaction(async (tx) => {
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: SHIELD_AUDIT.exported,
        entityType: ENTITY,
        entityId: item.id,
        afterJson: {
          coreFileId: item.coreFileId,
          ciphertextSize: buffer.length,
        },
        correlationId: input.correlationId,
      });
    });
    return { buffer, item: this.toView(item, null) };
  }

  /**
   * Ouvre un conteneur `.authvault` externe (double-clic Windows, clé USB).
   * Le conteneur doit correspondre à un élément du coffre de l'entreprise :
   * sa signature et ses métadonnées sont revérifiées avant déchiffrement.
   */
  async openContainer(input: {
    companyId: string;
    actorUserId: string;
    buffer: Buffer;
    correlationId?: string;
  }): Promise<{ buffer: Buffer; mime: string; filename: string }> {
    const decoded = decodeVaultContainer(input.buffer);
    const item = await this.prisma.shdVaultItem.findFirst({
      where: {
        id: decoded.header.itemId,
        companyId: input.companyId,
        deletedAt: null,
      },
      include: {
        signatureKey: { select: { publicKey: true } },
        fileKey: true,
      },
    });
    if (!item) throw new Error('SHIELD.VAULT_NOT_FOUND');
    if (item.status !== 'ENCRYPTED' && item.status !== 'VERIFIED') {
      throw new Error('SHIELD.VAULT_NOT_ENCRYPTED');
    }

    const master = this.keyring.requireMaster(input.companyId);
    const result = this.crypto.decryptVault(input.buffer, master, {
      signingPublicKey: item.signatureKey?.publicKey ?? undefined,
      requireSignature: Boolean(item.signatureKeyId || item.signature),
    });
    if (
      result.header.itemId !== item.id ||
      result.header.coreFileId !== item.coreFileId ||
      result.header.plaintextSha256 !== item.plaintextSha256
    ) {
      throw new Error('SHIELD.VAULT_METADATA_MISMATCH');
    }

    let title: string | null = null;
    if (item.documentId) {
      const doc = await this.prisma.docDocument.findFirst({
        where: { id: item.documentId, companyId: input.companyId },
        select: { title: true },
      });
      title = doc?.title ?? null;
    }

    await this.prisma.$transaction(async (tx) => {
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: SHIELD_AUDIT.externalOpen,
        entityType: ENTITY,
        entityId: item.id,
        afterJson: {
          coreFileId: item.coreFileId,
          keyId: item.fileKey?.keyId ?? null,
          bytes: input.buffer.length,
        },
        correlationId: input.correlationId,
      });
    });

    const base = (title ?? `shield-${item.id}`)
      .replace(/[^\w.\- ]+/g, '_')
      .slice(0, 80);
    return {
      buffer: result.plaintext,
      mime: result.header.mime,
      filename: `${base}${extensionForMime(result.header.mime)}`,
    };
  }

  private toView(
    item: {
      id: string;
      coreFileId: string;
      documentId: string | null;
      category: string;
      status: string;
      signatureKeyId: string | null;
      plaintextSha256: string;
      ciphertextSha384: string;
      plaintextSize: bigint;
      ciphertextSize: bigint;
      signature: string | null;
      createdAt: Date;
    },
    mime: string | null,
    documentTitle: string | null = null,
  ): VaultItemView {
    return {
      id: item.id,
      coreFileId: item.coreFileId,
      documentId: item.documentId,
      documentTitle,
      category: item.category,
      status: item.status,
      mime,
      plaintextSize: item.plaintextSize.toString(),
      ciphertextSize: item.ciphertextSize.toString(),
      plaintextSha256: item.plaintextSha256,
      ciphertextSha384: item.ciphertextSha384,
      signed: Boolean(item.signature),
      signatureKeyId: item.signatureKeyId,
      createdAt: item.createdAt.toISOString(),
    };
  }
}

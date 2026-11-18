import { Injectable, OnModuleInit } from '@nestjs/common';
import { DocLinkType, ShdProtectionMode } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { DocumentsService } from '../../documents/documents.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ShieldVaultService } from '../vault/vault.service';

export const SHIELD_PROTECTION_AUDIT = {
  policy: 'shield.protection.policy',
} as const;
const ENTITY = 'shd_protection_policy';
const PENDING_LIMIT = 100;
const PROCESS_BATCH = 50;

export type ProtectionPolicyView = {
  mode: ShdProtectionMode;
  updatedAt: string | null;
  updatedByUserId: string | null;
};

export type PendingProtectionDocument = {
  id: string;
  number: string;
  title: string;
  coreFileId: string;
  linkType: DocLinkType;
  visibility: string;
  createdAt: string;
};

export type ProtectionProcessSummary = {
  mode: ShdProtectionMode;
  protected: number;
  skipped: number;
  deferred: number;
  failed: number;
  remaining: number;
};

export type ProtectionOutcome = 'protected' | 'skipped' | 'deferred' | 'failed';

/**
 * Modes de protection §4.2 : MANUAL (action explicite), AUTO (tout document
 * importé) et HYBRID (documents rattachés à un lien métier). L'application
 * automatique exige un keyring déverrouillé ; sinon le document reste en
 * attente et le traitement reprend via `processPending`.
 */
@Injectable()
export class ShieldProtectionService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vault: ShieldVaultService,
    private readonly audit: AuditService,
    private readonly documents: DocumentsService,
  ) {}

  onModuleInit(): void {
    this.documents.setDocumentCreatedListener(async (input) => {
      await this.onDocumentCreated(input);
    });
  }

  async getPolicy(companyId: string): Promise<ProtectionPolicyView> {
    const row = await this.prisma.shdProtectionPolicy.findUnique({
      where: { companyId },
    });
    return {
      mode: row?.mode ?? ShdProtectionMode.MANUAL,
      updatedAt: row?.updatedAt.toISOString() ?? null,
      updatedByUserId: row?.updatedByUserId ?? null,
    };
  }

  async setPolicy(input: {
    companyId: string;
    actorUserId: string;
    mode: ShdProtectionMode;
    correlationId?: string;
  }): Promise<ProtectionPolicyView> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.shdProtectionPolicy.upsert({
        where: { companyId: input.companyId },
        create: {
          companyId: input.companyId,
          mode: input.mode,
          updatedByUserId: input.actorUserId,
        },
        update: { mode: input.mode, updatedByUserId: input.actorUserId },
      });
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: SHIELD_PROTECTION_AUDIT.policy,
        entityType: ENTITY,
        entityId: input.companyId,
        afterJson: { mode: row.mode },
        correlationId: input.correlationId,
      });
      return row;
    });
    return {
      mode: saved.mode,
      updatedAt: saved.updatedAt.toISOString(),
      updatedByUserId: saved.updatedByUserId,
    };
  }

  static isEligible(mode: ShdProtectionMode, linkType: DocLinkType): boolean {
    if (mode === ShdProtectionMode.AUTO) return true;
    if (mode === ShdProtectionMode.HYBRID) {
      return linkType !== DocLinkType.NONE;
    }
    return false;
  }

  /** Ne jette jamais : un échec de protection ne doit pas annuler l'import. */
  async onDocumentCreated(input: {
    companyId: string;
    actorUserId: string;
    document: { id: string; coreFileId: string; linkType: DocLinkType };
    correlationId?: string;
  }): Promise<ProtectionOutcome> {
    try {
      const policy = await this.getPolicy(input.companyId);
      if (
        !ShieldProtectionService.isEligible(
          policy.mode,
          input.document.linkType,
        )
      ) {
        return 'skipped';
      }
      await this.vault.encrypt({
        companyId: input.companyId,
        coreFileId: input.document.coreFileId,
        documentId: input.document.id,
        category: 'DOCUMENT',
        actorUserId: input.actorUserId,
        correlationId: input.correlationId,
      });
      return 'protected';
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (
        code === 'SHIELD.KEYRING_LOCKED' ||
        code === 'SHIELD.KEYRING_NOT_CONFIGURED' ||
        code === 'SHIELD.KEYRING_SIGNING_MISSING'
      ) {
        return 'deferred';
      }
      if (
        code === 'SHIELD.VAULT_DUPLICATE_CONTENT' ||
        code === 'SHIELD.VAULT_ALREADY_ENCRYPTED' ||
        code === 'SHIELD.DOCUMENT_MISMATCH'
      ) {
        return 'skipped';
      }
      return 'failed';
    }
  }

  async pending(
    companyId: string,
  ): Promise<{ mode: ShdProtectionMode; items: PendingProtectionDocument[] }> {
    const policy = await this.getPolicy(companyId);
    if (policy.mode === ShdProtectionMode.MANUAL) {
      return { mode: policy.mode, items: [] };
    }
    const vaulted = await this.prisma.shdVaultItem.findMany({
      where: { companyId, deletedAt: null, documentId: { not: null } },
      select: { documentId: true },
    });
    const vaultedIds = vaulted
      .map((row) => row.documentId)
      .filter((id): id is string => Boolean(id));
    const rows = await this.prisma.docDocument.findMany({
      where: {
        companyId,
        deletedAt: null,
        ...(policy.mode === ShdProtectionMode.HYBRID
          ? { linkType: { not: DocLinkType.NONE } }
          : {}),
        ...(vaultedIds.length > 0 ? { id: { notIn: vaultedIds } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: PENDING_LIMIT,
      select: {
        id: true,
        number: true,
        title: true,
        coreFileId: true,
        linkType: true,
        visibility: true,
        createdAt: true,
      },
    });
    return {
      mode: policy.mode,
      items: rows.map((row) => ({
        id: row.id,
        number: row.number,
        title: row.title,
        coreFileId: row.coreFileId,
        linkType: row.linkType,
        visibility: row.visibility,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async processPending(input: {
    companyId: string;
    actorUserId: string;
    correlationId?: string;
  }): Promise<ProtectionProcessSummary> {
    const { mode, items } = await this.pending(input.companyId);
    const summary: ProtectionProcessSummary = {
      mode,
      protected: 0,
      skipped: 0,
      deferred: 0,
      failed: 0,
      remaining: 0,
    };
    if (mode === ShdProtectionMode.MANUAL) return summary;

    for (const doc of items.slice(0, PROCESS_BATCH)) {
      const outcome = await this.onDocumentCreated({
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        document: {
          id: doc.id,
          coreFileId: doc.coreFileId,
          linkType: doc.linkType,
        },
        correlationId: input.correlationId,
      });
      if (outcome === 'protected') summary.protected += 1;
      else if (outcome === 'skipped') summary.skipped += 1;
      else if (outcome === 'failed') summary.failed += 1;
      else {
        summary.deferred += 1;
        break;
      }
    }
    summary.remaining =
      items.length - summary.protected - summary.skipped - summary.failed;
    return summary;
  }
}

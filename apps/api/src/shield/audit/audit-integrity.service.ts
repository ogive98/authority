import { Injectable } from '@nestjs/common';
import { createPublicKey, sign, verify } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { auditEventHash, checkpointPayload } from '../../audit/audit-chain';
import { ShieldKeyringService } from '../core/keyring.service';

const AUDIT_CHECKPOINT_CREATED = 'shield.audit.checkpoint';
const AUDIT_ENTITY = 'shd_audit_checkpoint';

export type AuditChainStatus = {
  enabled: boolean;
  headSeq: string | null;
  headHash: string | null;
  checkpoints: number;
  lastCheckpointAt: string | null;
};

export type AuditVerifyIssue = {
  seq: string;
  kind:
    | 'sequence_gap'
    | 'link_mismatch'
    | 'hash_mismatch'
    | 'checkpoint_mismatch'
    | 'checkpoint_signature';
  detail: string;
};

export type AuditCheckpointView = {
  id: string;
  seq: string;
  hash: string;
  signed: boolean;
  ok: boolean;
  createdAt: string;
};

export type AuditVerifyReport = {
  ok: boolean;
  companyId: string;
  events: number;
  legacyEvents: number;
  firstSeq: string | null;
  lastSeq: string | null;
  headHash: string | null;
  checkpoints: AuditCheckpointView[];
  files: {
    total: number;
    verified: number;
    failed: number;
    lastVerifiedAt: string | null;
  };
  issues: AuditVerifyIssue[];
  verifiedAt: string;
};

/** Chaîne de hachage du journal + checkpoints signés (Phase 5). */
@Injectable()
export class ShieldAuditIntegrityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly keyring: ShieldKeyringService,
  ) {}

  async chainStatus(companyId: string): Promise<AuditChainStatus> {
    const [head, count, last] = await Promise.all([
      this.prisma.audChainHead.findUnique({
        where: { companyId },
        select: { seq: true, hash: true },
      }),
      this.prisma.shdAuditCheckpoint.count({ where: { companyId } }),
      this.prisma.shdAuditCheckpoint.findFirst({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ]);
    const seq = head?.seq ?? 0n;
    return {
      enabled: seq > 0n,
      headSeq: seq > 0n ? seq.toString() : null,
      headHash: seq > 0n ? head!.hash : null,
      checkpoints: count,
      lastCheckpointAt: last?.createdAt.toISOString() ?? null,
    };
  }

  async verify(companyId: string): Promise<AuditVerifyReport> {
    const rows = await this.prisma.audEvent.findMany({
      where: { companyId, chainSeq: { not: null } },
      orderBy: { chainSeq: 'asc' },
      select: {
        chainSeq: true,
        prevHash: true,
        hash: true,
        actorUserId: true,
        action: true,
        entityType: true,
        entityId: true,
        occurredAt: true,
        beforeJson: true,
        afterJson: true,
        correlationId: true,
      },
    });
    const legacyEvents = await this.prisma.audEvent.count({
      where: { companyId, chainSeq: null },
    });
    const [filesTotal, filesVerified, filesFailed, lastFile] =
      await Promise.all([
        this.prisma.shdVaultItem.count({
          where: { companyId, deletedAt: null },
        }),
        this.prisma.shdVaultItem.count({
          where: { companyId, deletedAt: null, status: 'VERIFIED' },
        }),
        this.prisma.shdVaultItem.count({
          where: { companyId, deletedAt: null, status: 'FAILED' },
        }),
        this.prisma.shdVaultItem.findFirst({
          where: { companyId, deletedAt: null, status: 'VERIFIED' },
          orderBy: { updatedAt: 'desc' },
          select: { updatedAt: true },
        }),
      ]);

    const issues: AuditVerifyIssue[] = [];
    const bySeq = new Map<string, string>();
    let prev = '';
    let expected = 1n;
    for (const row of rows) {
      const seq = row.chainSeq!;
      const label = seq.toString();
      bySeq.set(label, row.hash ?? '');
      if (seq !== expected) {
        issues.push({
          seq: label,
          kind: 'sequence_gap',
          detail: `séquence attendue ${expected.toString()}`,
        });
      }
      if ((row.prevHash ?? '') !== prev) {
        issues.push({
          seq: label,
          kind: 'link_mismatch',
          detail: 'empreinte précédente incohérente',
        });
      }
      const computed = auditEventHash({
        seq,
        prevHash: row.prevHash ?? '',
        companyId,
        actorUserId: row.actorUserId ?? null,
        action: row.action,
        entityType: row.entityType ?? null,
        entityId: row.entityId ?? null,
        occurredAt: row.occurredAt.toISOString(),
        beforeJson: row.beforeJson,
        afterJson: row.afterJson,
        correlationId: row.correlationId ?? null,
      });
      if (computed !== row.hash) {
        issues.push({
          seq: label,
          kind: 'hash_mismatch',
          detail: 'empreinte recalculée différente',
        });
      }
      prev = row.hash ?? computed;
      expected = seq + 1n;
    }

    const checkpointRows = await this.prisma.shdAuditCheckpoint.findMany({
      where: { companyId },
      orderBy: { seq: 'desc' },
      take: 100,
    });
    const checkpoints: AuditCheckpointView[] = [];
    for (const checkpoint of checkpointRows) {
      const seqLabel = checkpoint.seq.toString();
      let ok = true;
      if (bySeq.has(seqLabel) && bySeq.get(seqLabel) !== checkpoint.hash) {
        ok = false;
        issues.push({
          seq: seqLabel,
          kind: 'checkpoint_mismatch',
          detail: 'checkpoint ne correspond pas à l’événement',
        });
      }
      if (checkpoint.signature && checkpoint.signingKeyId) {
        const key = await this.prisma.shdKey.findUnique({
          where: { id: checkpoint.signingKeyId },
          select: { publicKey: true },
        });
        let verified = false;
        if (key?.publicKey) {
          try {
            verified = verify(
              null,
              checkpointPayload({
                companyId,
                seq: checkpoint.seq,
                hash: checkpoint.hash,
              }),
              createPublicKey(key.publicKey),
              Buffer.from(checkpoint.signature, 'base64'),
            );
          } catch {
            verified = false;
          }
        }
        if (!verified) {
          ok = false;
          issues.push({
            seq: seqLabel,
            kind: 'checkpoint_signature',
            detail: 'signature Ed25519 invalide',
          });
        }
      }
      checkpoints.push({
        id: checkpoint.id,
        seq: seqLabel,
        hash: checkpoint.hash,
        signed: Boolean(checkpoint.signature),
        ok,
        createdAt: checkpoint.createdAt.toISOString(),
      });
    }

    return {
      ok: issues.length === 0,
      companyId,
      events: rows.length,
      legacyEvents,
      firstSeq: rows[0]?.chainSeq?.toString() ?? null,
      lastSeq: rows[rows.length - 1]?.chainSeq?.toString() ?? null,
      headHash: rows[rows.length - 1]?.hash ?? null,
      checkpoints,
      files: {
        total: filesTotal,
        verified: filesVerified,
        failed: filesFailed,
        lastVerifiedAt: lastFile?.updatedAt.toISOString() ?? null,
      },
      issues,
      verifiedAt: new Date().toISOString(),
    };
  }

  /** Crée un checkpoint signé du sommet courant — keyring déverrouillé requis. */
  async createCheckpoint(input: {
    companyId: string;
    actorUserId: string;
  }): Promise<AuditCheckpointView> {
    const head = await this.prisma.audChainHead.findUnique({
      where: { companyId: input.companyId },
      select: { seq: true, hash: true },
    });
    if (!head || head.seq === 0n) {
      throw new Error('SHIELD.AUDIT_CHAIN_EMPTY');
    }
    const signing = await this.keyring.activeSigningKey(input.companyId);
    if (!signing) throw new Error('SHIELD.KEYRING_SIGNING_MISSING');
    const key = await this.keyring.signingKeyObject(input.companyId);
    const signature = sign(
      null,
      checkpointPayload({
        companyId: input.companyId,
        seq: head.seq,
        hash: head.hash,
      }),
      key,
    ).toString('base64');

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.shdAuditCheckpoint.create({
        data: {
          companyId: input.companyId,
          seq: head.seq,
          hash: head.hash,
          signingKeyId: signing.id,
          signature,
          createdByUserId: input.actorUserId,
        },
      });
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: AUDIT_CHECKPOINT_CREATED,
        entityType: AUDIT_ENTITY,
        entityId: row.id,
        afterJson: { seq: head.seq.toString(), hash: head.hash },
      });
      return row;
    });

    return {
      id: created.id,
      seq: created.seq.toString(),
      hash: created.hash,
      signed: true,
      ok: true,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async listCheckpoints(companyId: string): Promise<AuditCheckpointView[]> {
    const rows = await this.prisma.shdAuditCheckpoint.findMany({
      where: { companyId },
      orderBy: { seq: 'desc' },
      take: 100,
    });
    return rows.map((row) => ({
      id: row.id,
      seq: row.seq.toString(),
      hash: row.hash,
      signed: Boolean(row.signature),
      ok: true,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}

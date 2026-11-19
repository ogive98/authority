import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { auditEventHash } from './audit-chain';

export interface AuditAppendInput {
  companyId?: string;
  siteId?: string;
  actorUserId?: string;
  action: string;
  entityType?: string;
  entityId?: string;
  beforeJson?: Prisma.InputJsonValue;
  afterJson?: Prisma.InputJsonValue;
  ip?: string;
  device?: string;
  correlationId?: string;
  mode?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Append-only: never update or delete aud_event rows.
   * Company-scoped events are chained: seq/prev_hash/hash plus a locked
   * aud_chain_head row keep the per-company hash chain continuous.
   */
  async append(
    tx: Prisma.TransactionClient,
    input: AuditAppendInput,
  ): Promise<{ id: string }> {
    const occurredAt = new Date();
    let chain:
      | { seq: bigint; prevHash: string; hash: string }
      | undefined;

    if (input.companyId) {
      const companyId = input.companyId;
      await tx.$executeRaw`
        INSERT INTO aud_chain_head (company_id, seq, hash, updated_at)
        VALUES (${companyId}::uuid, 0, '', NOW())
        ON CONFLICT (company_id) DO NOTHING
      `;
      const head = await tx.$queryRaw<{ seq: bigint; hash: string }[]>`
        SELECT seq, hash FROM aud_chain_head
        WHERE company_id = ${companyId}::uuid
        FOR UPDATE
      `;
      const prevHash = head[0]?.hash ?? '';
      const seq = (head[0]?.seq ?? 0n) + 1n;
      const hash = auditEventHash({
        seq,
        prevHash,
        companyId,
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        occurredAt: occurredAt.toISOString(),
        beforeJson: input.beforeJson ?? null,
        afterJson: input.afterJson ?? null,
        correlationId: input.correlationId ?? null,
      });
      chain = { seq, prevHash, hash };
    }

    const row = await tx.audEvent.create({
      data: {
        companyId: input.companyId,
        siteId: input.siteId,
        actorUserId: input.actorUserId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        beforeJson: input.beforeJson,
        afterJson: input.afterJson,
        ip: input.ip,
        device: input.device,
        correlationId: input.correlationId,
        mode: input.mode,
        occurredAt,
        chainSeq: chain?.seq,
        prevHash: chain?.prevHash,
        hash: chain?.hash,
      },
      select: { id: true },
    });

    if (chain && input.companyId) {
      await tx.$executeRaw`
        UPDATE aud_chain_head
        SET seq = ${chain.seq}, hash = ${chain.hash}, updated_at = NOW()
        WHERE company_id = ${input.companyId}::uuid
      `;
    }
    return row;
  }
}

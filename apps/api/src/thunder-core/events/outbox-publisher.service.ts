import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { CoreOutbox, Prisma } from '@prisma/client';
import type Redis from 'ioredis';
import { resolveOutboxMaxPublishAttempts } from '../../common/json-safety';
import { RedisService } from '../../infrastructure/redis.service';
import { PrismaService } from '../../prisma/prisma.service';
import { withThunderSpan } from '../observability/tracing';
import { thunderEventStreamKey } from '../thunder.constants';
import { buildEventEnvelope } from './event-envelope.builder';
import { OutboxDlqService } from './outbox-dlq.service';

const DEFAULT_BATCH = 100;
const MIN_BATCH = 1;
const MAX_BATCH = 200;

type ClaimedOutboxRow = {
  id: string;
  companyId: string | null;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  eventVersion: number;
  payloadJson: Prisma.JsonValue;
  headers: Prisma.JsonValue | null;
  createdAt: Date;
  publishedAt: Date | null;
  publishAttempts: number;
};

/** Clamp outbox batch to 1–200 (THU-HARD-01). */
export function clampOutboxBatchSize(
  value: number,
  fallback = DEFAULT_BATCH,
): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(MAX_BATCH, Math.max(MIN_BATCH, Math.trunc(value)));
}

/** Configurable outbox batch from env (THU-HARD-01). */
export function resolveOutboxBatchSize(
  raw: string | undefined = process.env.THUNDER_OUTBOX_BATCH_SIZE,
  fallback = DEFAULT_BATCH,
): number {
  if (raw === undefined || raw === '') {
    return clampOutboxBatchSize(fallback, fallback);
  }
  return clampOutboxBatchSize(Number(raw), fallback);
}

@Injectable()
export class OutboxPublisherService implements OnModuleDestroy {
  private readonly logger = new Logger(OutboxPublisherService.name);
  private publisherRedis: Redis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly outboxDlq: OutboxDlqService,
  ) {}

  /**
   * Claim unpublished rows with FOR UPDATE SKIP LOCKED (multi-publisher safe),
   * then XADD + mark published inside the same transaction.
   * After N failed publishes → core_outbox_dlq (THU-HARD-05).
   */
  async publishDue(limit = resolveOutboxBatchSize()): Promise<number> {
    return withThunderSpan(
      'thunder.outbox.publish',
      { 'thunder.batch_limit': clampOutboxBatchSize(limit) },
      async (span) => {
        const published = await this.publishDueInner(limit);
        span.setAttribute('thunder.published_count', published);
        return published;
      },
    );
  }

  private async publishDueInner(
    limit = resolveOutboxBatchSize(),
  ): Promise<number> {
    const connection = this.getPublisherRedis();
    if (!connection) {
      return 0;
    }

    const batchSize = clampOutboxBatchSize(limit);
    const maxAttempts = resolveOutboxMaxPublishAttempts();

    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<ClaimedOutboxRow[]>`
        SELECT
          id,
          company_id AS "companyId",
          aggregate_type AS "aggregateType",
          aggregate_id AS "aggregateId",
          event_type AS "eventType",
          event_version AS "eventVersion",
          payload_json AS "payloadJson",
          headers,
          created_at AS "createdAt",
          published_at AS "publishedAt",
          publish_attempts AS "publishAttempts"
        FROM core_outbox
        WHERE published_at IS NULL
        ORDER BY created_at ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      `;

      if (rows.length === 0) {
        return 0;
      }

      const streamKey = thunderEventStreamKey();
      type Prepared = {
        row: ClaimedOutboxRow;
        data?: string;
        error?: string;
      };
      const prepared: Prepared[] = rows.map((row) => {
        try {
          const data = JSON.stringify(
            buildEventEnvelope(this.toCoreOutbox(row)),
          );
          if (typeof data !== 'string') {
            return {
              row,
              error: `Envelope serialization produced no payload for outbox row ${row.id}`,
            };
          }
          return { row, data };
        } catch (error) {
          return {
            row,
            error:
              error instanceof Error
                ? error.message
                : `Envelope build failed for outbox row ${row.id}`,
          };
        }
      });

      // One Redis round-trip for the whole batch (was: one XADD per row).
      const pipeline = connection.pipeline();
      for (const item of prepared) {
        if (item.data !== undefined) {
          pipeline.xadd(streamKey, '*', 'data', item.data);
        }
      }
      const results = await pipeline.exec();

      const publishedIds: string[] = [];
      const failures: Array<{ row: ClaimedOutboxRow; message: string }> = [];
      let resultIndex = 0;
      for (const item of prepared) {
        if (item.error !== undefined) {
          failures.push({ row: item.row, message: item.error });
          continue;
        }
        const entry = results?.[resultIndex];
        resultIndex += 1;
        if (!entry) {
          failures.push({
            row: item.row,
            message: 'Publish pipeline returned no result',
          });
        } else if (entry[0]) {
          failures.push({ row: item.row, message: entry[0].message });
        } else {
          publishedIds.push(item.row.id);
        }
      }

      if (publishedIds.length > 0) {
        await tx.coreOutbox.updateMany({
          where: { id: { in: publishedIds } },
          data: {
            publishedAt: new Date(),
            publishAttempts: { increment: 1 },
          },
        });
      }

      for (const failure of failures) {
        await this.recordFailure(tx, failure.row, failure.message, maxAttempts);
      }

      return publishedIds.length;
    });
  }

  private async recordFailure(
    tx: Prisma.TransactionClient,
    row: ClaimedOutboxRow,
    message: string,
    maxAttempts: number,
  ): Promise<void> {
    const nextAttempts = row.publishAttempts + 1;

    if (nextAttempts >= maxAttempts) {
      await this.outboxDlq.record(tx, {
        outboxId: row.id,
        companyId: row.companyId,
        aggregateType: row.aggregateType,
        aggregateId: row.aggregateId,
        eventType: row.eventType,
        eventVersion: row.eventVersion,
        payloadJson: row.payloadJson,
        headers: row.headers,
        lastError: message,
        publishAttempts: nextAttempts,
        createdAt:
          row.createdAt instanceof Date
            ? row.createdAt
            : new Date(row.createdAt),
      });
      await tx.coreOutbox.delete({ where: { id: row.id } });
      return;
    }

    await tx.coreOutbox.update({
      where: { id: row.id },
      data: { publishAttempts: nextAttempts },
    });
    this.logger.warn(
      `Outbox publish failed for ${row.id} (attempt ${nextAttempts}/${maxAttempts}): ${message}`,
    );
  }

  private toCoreOutbox(row: ClaimedOutboxRow): CoreOutbox {
    return {
      id: row.id,
      companyId: row.companyId,
      aggregateType: row.aggregateType,
      aggregateId: row.aggregateId,
      eventType: row.eventType,
      eventVersion: row.eventVersion,
      payloadJson: row.payloadJson,
      headers: row.headers,
      createdAt:
        row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt),
      publishedAt: row.publishedAt
        ? row.publishedAt instanceof Date
          ? row.publishedAt
          : new Date(row.publishedAt)
        : null,
      publishAttempts: row.publishAttempts,
    };
  }

  private getPublisherRedis(): Redis | null {
    if (!this.publisherRedis) {
      this.publisherRedis = this.redis.createBullConnection();
    }
    return this.publisherRedis;
  }

  onModuleDestroy(): void {
    if (this.publisherRedis) {
      try {
        this.publisherRedis.disconnect();
      } catch {
        // ignore shutdown races
      }
      this.publisherRedis = null;
    }
  }
}

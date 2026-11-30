import { createHash } from 'node:crypto';

export type AuditChainFields = {
  seq: bigint;
  prevHash: string;
  companyId: string;
  actorUserId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  occurredAt: string;
  beforeJson: unknown;
  afterJson: unknown;
  correlationId: string | null;
};

/** JSON déterministe : clés triées, aucune dépendance à l'ordre d'insertion. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value ?? null));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = sortValue((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/** Empreinte d'un événement chaîné : SHA-256(prevHash | payload canonique). */
export function auditEventHash(fields: AuditChainFields): string {
  const payload = canonicalJson([
    fields.seq.toString(),
    fields.prevHash,
    fields.companyId,
    fields.actorUserId,
    fields.action,
    fields.entityType,
    fields.entityId,
    fields.occurredAt,
    fields.beforeJson ?? null,
    fields.afterJson ?? null,
    fields.correlationId,
  ]);
  return createHash('sha256')
    .update(`${fields.prevHash}|${payload}`)
    .digest('hex');
}

/** Payload signé par un checkpoint Ed25519. */
export function checkpointPayload(input: {
  companyId: string;
  seq: bigint;
  hash: string;
}): Buffer {
  return Buffer.from(
    canonicalJson([
      'checkpoint:v1',
      input.companyId,
      input.seq.toString(),
      input.hash,
    ]),
    'utf8',
  );
}

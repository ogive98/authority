import { generateKeyPairSync } from 'node:crypto';
import { auditEventHash } from '../../audit/audit-chain';
import type { AuditService } from '../../audit/audit.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { ShieldKeyringService } from '../core/keyring.service';
import { ShieldAuditIntegrityService } from './audit-integrity.service';

const COMPANY = '11111111-1111-1111-1111-111111111111';
const AT = new Date('2026-11-18T10:00:00.000Z');

type ChainRow = {
  chainSeq: bigint;
  prevHash: string;
  hash: string;
  actorUserId: null;
  action: string;
  entityType: null;
  entityId: null;
  occurredAt: Date;
  beforeJson: null;
  afterJson: null;
  correlationId: null;
};

function buildChain(size: number): ChainRow[] {
  const rows: ChainRow[] = [];
  let prev = '';
  for (let i = 1; i <= size; i += 1) {
    const seq = BigInt(i);
    const hash = auditEventHash({
      seq,
      prevHash: prev,
      companyId: COMPANY,
      actorUserId: null,
      action: `action.${i}`,
      entityType: null,
      entityId: null,
      occurredAt: AT.toISOString(),
      beforeJson: null,
      afterJson: null,
      correlationId: null,
    });
    rows.push({
      chainSeq: seq,
      prevHash: prev,
      hash,
      actorUserId: null,
      action: `action.${i}`,
      entityType: null,
      entityId: null,
      occurredAt: AT,
      beforeJson: null,
      afterJson: null,
      correlationId: null,
    });
    prev = hash;
  }
  return rows;
}

function harness(rows: ChainRow[]) {
  const checkpoints: {
    id: string;
    companyId: string;
    seq: bigint;
    hash: string;
    signingKeyId: string | null;
    signature: string | null;
    createdByUserId: string | null;
    createdAt: Date;
  }[] = [];
  const tx = {
    shdAuditCheckpoint: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: `cp-${checkpoints.length + 1}`,
          createdAt: new Date(),
          ...(data as object),
        } as (typeof checkpoints)[number];
        checkpoints.push(row);
        return Promise.resolve(row);
      }),
    },
  };
  const prisma = {
    audEvent: {
      findMany: jest.fn(() => Promise.resolve(rows)),
      count: jest.fn(() => Promise.resolve(2)),
    },
    shdAuditCheckpoint: {
      findMany: jest.fn(() => Promise.resolve([...checkpoints].reverse())),
      findFirst: jest.fn(() =>
        Promise.resolve(
          checkpoints[0] ? { createdAt: checkpoints[0].createdAt } : null,
        ),
      ),
      count: jest.fn(() => Promise.resolve(checkpoints.length)),
    },
    audChainHead: {
      findUnique: jest.fn(() =>
        Promise.resolve(
          rows.length > 0
            ? {
                seq: rows[rows.length - 1].chainSeq,
                hash: rows[rows.length - 1].hash,
              }
            : null,
        ),
      ),
    },
    shdKey: { findUnique: jest.fn(() => Promise.resolve(null as unknown)) },
    shdVaultItem: {
      count: jest.fn(() => Promise.resolve(0)),
      findFirst: jest.fn(() => Promise.resolve(null as unknown)),
    },
    $transaction: jest.fn((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  };
  const audit = { append: jest.fn(() => Promise.resolve({ id: 'aud' })) };
  return { prisma, tx, audit, checkpoints };
}

describe('ShieldAuditIntegrityService', () => {
  it('vérifie une chaîne intègre', async () => {
    const rows = buildChain(5);
    const { prisma, audit } = harness(rows);
    const service = new ShieldAuditIntegrityService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      {} as ShieldKeyringService,
    );

    const report = await service.verify(COMPANY);

    expect(report.ok).toBe(true);
    expect(report.events).toBe(5);
    expect(report.legacyEvents).toBe(2);
    expect(report.firstSeq).toBe('1');
    expect(report.lastSeq).toBe('5');
    expect(report.issues).toEqual([]);
  });

  it('détecte un événement altéré et une rupture de lien', async () => {
    const rows = buildChain(4);
    rows[2].hash = 'f'.repeat(64);
    const { prisma, audit } = harness(rows);
    const service = new ShieldAuditIntegrityService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      {} as ShieldKeyringService,
    );

    const report = await service.verify(COMPANY);

    expect(report.ok).toBe(false);
    expect(report.issues.map((i) => i.kind)).toEqual(
      expect.arrayContaining(['hash_mismatch', 'link_mismatch']),
    );
  });

  it('signe un checkpoint Ed25519 et le vérifie', async () => {
    const rows = buildChain(3);
    const { prisma, audit, checkpoints } = harness(rows);
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const keyring = {
      activeSigningKey: jest.fn(() =>
        Promise.resolve({
          id: 'key-1',
          publicKey: publicKey.export({ type: 'spki', format: 'pem' }),
        }),
      ),
      signingKeyObject: jest.fn(() => Promise.resolve(privateKey)),
    };
    const service = new ShieldAuditIntegrityService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      keyring as unknown as ShieldKeyringService,
    );

    const view = await service.createCheckpoint({
      companyId: COMPANY,
      actorUserId: 'user-1',
    });

    expect(view.signed).toBe(true);
    expect(view.seq).toBe('3');
    expect(checkpoints).toHaveLength(1);
    expect(audit.append).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'shield.audit.checkpoint' }),
    );

    prisma.shdKey.findUnique.mockResolvedValue({
      publicKey: publicKey.export({ type: 'spki', format: 'pem' }),
    });
    const report = await service.verify(COMPANY);
    expect(report.checkpoints[0].signed).toBe(true);
    expect(report.ok).toBe(true);
  });

  it('refuse un checkpoint sans chaîne ou keyring verrouillé', async () => {
    const { prisma, audit } = harness([]);
    const service = new ShieldAuditIntegrityService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      {} as ShieldKeyringService,
    );
    await expect(
      service.createCheckpoint({ companyId: COMPANY, actorUserId: 'user-1' }),
    ).rejects.toThrow('SHIELD.AUDIT_CHAIN_EMPTY');
  });
});

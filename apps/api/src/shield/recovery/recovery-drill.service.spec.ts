import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BckBackupStatus } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ShieldRecoveryDrillService } from './recovery-drill.service';

const COMPANY = '11111111-1111-1111-1111-111111111111';
const DRILL_DIR = join(process.cwd(), 'data/backups/.jest-drill');

type BackupFixture = {
  id: string;
  companyId: string;
  label: string | null;
  status: BckBackupStatus;
  restorable: boolean;
  artifactPath: string | null;
  checksumSha256: string | null;
  manifest: { schemaVersion: string; applicationVersion: string } | null;
};

function harness(backup: BackupFixture | null, drills: unknown[] = []) {
  const created: Record<string, unknown>[] = [];
  const tx = {
    shdRecoveryDrill: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `drill-${created.length + 1}`, ...data };
        created.push(row);
        return Promise.resolve(row);
      }),
    },
  };
  const prisma = {
    bckBackup: { findFirst: jest.fn(() => Promise.resolve(backup)) },
    shdRecoveryDrill: {
      findMany: jest.fn(() => Promise.resolve(drills)),
      findFirst: jest.fn(() => Promise.resolve(drills[0] ?? null)),
      count: jest.fn(() => Promise.resolve(drills.length)),
    },
    $queryRaw: jest.fn(() => Promise.resolve([{ '?column?': 1 }])),
    $transaction: jest.fn((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  };
  const audit = { append: jest.fn(() => Promise.resolve({ id: 'aud' })) };
  return { prisma, tx, audit, created };
}

async function artifact(name: string, content: Buffer): Promise<string> {
  await mkdir(DRILL_DIR, { recursive: true });
  const relative = `.jest-drill/${name}`;
  await writeFile(join(process.cwd(), 'data/backups', relative), content);
  return relative;
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

describe('ShieldRecoveryDrillService', () => {
  afterAll(async () => {
    await rm(DRILL_DIR, { recursive: true, force: true });
  });

  function service(prisma: unknown, audit: unknown) {
    return new ShieldRecoveryDrillService(
      prisma as PrismaService,
      audit as AuditService,
    );
  }

  it('réussit une répétition sur une sauvegarde vérifiée et la journalise', async () => {
    const bytes = Buffer.concat([Buffer.from('PGDMP'), Buffer.alloc(64, 0)]);
    const relative = await artifact('ok.dump', bytes);
    const backup: BackupFixture = {
      id: 'b-1',
      companyId: COMPANY,
      label: 'Sauvegarde nightly',
      status: BckBackupStatus.VERIFIED,
      restorable: true,
      artifactPath: relative,
      checksumSha256: sha256(bytes),
      manifest: {
        schemaVersion: '20261119000000',
        applicationVersion: '1.0.0',
      },
    };
    const { prisma, audit, created } = harness(backup);

    const view = await service(prisma, audit).runDrill({
      companyId: COMPANY,
      actorUserId: 'user-1',
    });

    expect(view.status).toBe('PASS');
    expect(view.checks.find((c) => c.id === 'checksum')?.status).toBe('ok');
    expect(view.checks.find((c) => c.id === 'format')?.status).toBe('ok');
    expect(created).toHaveLength(1);
    expect(audit.append).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'shield.recovery.drill',
        entityId: 'drill-1',
      }),
    );
  });

  it('reconnaît un dump logique par lecture en flux', async () => {
    const body = JSON.stringify({
      format: 'authority.logical_dump.v1',
      companyId: COMPANY,
      files: Array.from({ length: 200 }, (_, i) => ({ id: `f-${i}` })),
    });
    const bytes = Buffer.from(body, 'utf8');
    const relative = await artifact('logical.dump', bytes);
    const backup: BackupFixture = {
      id: 'b-log',
      companyId: COMPANY,
      label: 'Dump logique',
      status: BckBackupStatus.VERIFIED,
      restorable: true,
      artifactPath: relative,
      checksumSha256: sha256(bytes),
      manifest: { schemaVersion: 'd305', applicationVersion: '0.0.1' },
    };
    const { prisma, audit } = harness(backup);

    const view = await service(prisma, audit).runDrill({
      companyId: COMPANY,
      actorUserId: 'user-1',
    });

    expect(view.status).toBe('PASS');
    expect(view.checks.find((c) => c.id === 'artifact_present')?.detail).toBe(
      `${bytes.byteLength} octet(s) — lu en flux`,
    );
    expect(view.checks.find((c) => c.id === 'format')?.detail).toBe(
      'Format détecté: logical_company',
    );
  });

  it('échoue quand l’artefact est absent et saute les contrôles dépendants', async () => {
    const backup: BackupFixture = {
      id: 'b-2',
      companyId: COMPANY,
      label: null,
      status: BckBackupStatus.VERIFIED,
      restorable: true,
      artifactPath: '.jest-drill/missing.dump',
      checksumSha256: 'a'.repeat(64),
      manifest: null,
    };
    const { prisma, audit } = harness(backup);

    const view = await service(prisma, audit).runDrill({
      companyId: COMPANY,
      actorUserId: 'user-1',
    });

    expect(view.status).toBe('FAIL');
    expect(view.checks.find((c) => c.id === 'artifact_present')?.status).toBe(
      'fail',
    );
    expect(view.checks.find((c) => c.id === 'checksum')?.status).toBe(
      'skipped',
    );
    expect(view.checks.find((c) => c.id === 'manifest')?.status).toBe('warn');
  });

  it('échoue sur empreinte incohérente', async () => {
    const bytes = Buffer.concat([Buffer.from('PGDMP'), Buffer.alloc(32, 1)]);
    const relative = await artifact('tampered.dump', bytes);
    const backup: BackupFixture = {
      id: 'b-3',
      companyId: COMPANY,
      label: null,
      status: BckBackupStatus.VERIFIED,
      restorable: true,
      artifactPath: relative,
      checksumSha256: 'b'.repeat(64),
      manifest: { schemaVersion: '1', applicationVersion: '1' },
    };
    const { prisma, audit } = harness(backup);

    const view = await service(prisma, audit).runDrill({
      companyId: COMPANY,
      actorUserId: 'user-1',
    });

    expect(view.status).toBe('FAIL');
    expect(view.checks.find((c) => c.id === 'checksum')?.status).toBe('fail');
    expect(view.checks.find((c) => c.id === 'format')?.status).toBe('fail');
  });

  it('refuse sans sauvegarde restaurable', async () => {
    const { prisma, audit } = harness(null);
    await expect(
      service(prisma, audit).runDrill({
        companyId: COMPANY,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('SHIELD.RECOVERY_NO_BACKUP');
  });

  it('calcule un résumé avec staleness au-delà de 90 jours', async () => {
    const old = new Date(Date.now() - 120 * 86_400_000);
    const drills = [
      {
        id: 'd-1',
        backupId: 'b-1',
        status: 'PASS',
        checksJson: { checks: [], durationMs: 12 },
        startedAt: old,
        finishedAt: old,
      },
    ];
    const { prisma, audit } = harness(null, drills);

    const summary = await service(prisma, audit).summary(COMPANY);

    expect(summary.total).toBe(1);
    expect(summary.lastDrill?.id).toBe('d-1');
    expect(summary.stale).toBe(true);
    expect(summary.lastPassAt).toBe(old.toISOString());
  });
});

import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../audit/outbox.service';
import { BackupService } from '../backup/backup.service';
import { PrismaService } from '../prisma/prisma.service';
import { RepairFacade } from '../repair/repair.facade';
import { JobEnqueueService } from '../thunder-core/jobs/job-enqueue.service';
import { MonitorSnapshotService } from '../thunder-core/observability/monitor-snapshot.service';
import { ShieldAuditIntegrityService } from './audit/audit-integrity.service';
import { ShieldRecoveryDrillService } from './recovery/recovery-drill.service';
import { ShieldService } from './shield.service';

const COMPANY = '11111111-1111-1111-1111-111111111111';

function backupDashboard(
  overrides: Partial<{
    counts: {
      total: number;
      verified: number;
      failed: number;
      locked: number;
      restorable: number;
    };
    lastBackup: unknown;
    lastVerified: unknown;
    openRestoreRequests: number;
    schedule: unknown;
  }> = {},
) {
  return {
    counts: { total: 3, verified: 3, failed: 0, locked: 0, restorable: 3 },
    lastBackup: {
      id: 'b-1',
      label: 'nightly',
      scope: 'DATABASE',
      status: 'VERIFIED',
      restorable: true,
      createdAt: new Date().toISOString(),
    },
    lastVerified: null,
    openRestoreRequests: 0,
    schedule: {
      autoBackup: { enabled: true, hourTunis: 2, timezone: 'Africa/Tunis' },
      retention: { enabled: true, hourTunis: 3, timezone: 'Africa/Tunis' },
    },
    ...overrides,
  };
}

function monitorSnapshot(overrides: Record<string, unknown> = {}) {
  return {
    systemMode: 'NORMAL',
    pressure: { shedP4: false },
    cpu: { usageRatio: 0.12 },
    ram: { usageRatio: 0.44 },
    db: { ok: true },
    redis: { configured: true, ok: true },
    api: { p95Ms: 42 },
    events: { outboxLag: 0 },
    jobs: { dlq: 0, pending: 1, running: 0, failed: 0 },
    workers: { enabled: true },
    ...overrides,
  };
}

function chainStatus(overrides: Record<string, unknown> = {}) {
  return {
    enabled: true,
    headSeq: '12',
    headHash: 'f'.repeat(64),
    checkpoints: 2,
    lastCheckpointAt: new Date().toISOString(),
    ...overrides,
  };
}

function recoverySummary(overrides: Record<string, unknown> = {}) {
  return {
    lastDrill: {
      id: 'd-1',
      backupId: 'b-1',
      backupLabel: null,
      status: 'PASS',
      checks: [],
      durationMs: 10,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
    },
    total: 2,
    passed: 2,
    failed: 0,
    lastPassAt: new Date().toISOString(),
    stale: false,
    ...overrides,
  };
}

function harness(input?: {
  backup?: ReturnType<typeof backupDashboard>;
  repair?: Record<string, unknown>;
  monitor?: (() => Promise<unknown>) | (() => unknown);
  chain?: (() => Promise<unknown>) | (() => unknown);
  recovery?: (() => Promise<unknown>) | (() => unknown);
  dbOk?: boolean;
}) {
  const prisma = {
    coreFile: { count: jest.fn(() => Promise.resolve(3)) },
    audEvent: {
      count: jest.fn(() => Promise.resolve(5)),
      findFirst: jest.fn(() => Promise.resolve({ occurredAt: new Date() })),
    },
    thunderJob: { findFirst: jest.fn(() => Promise.resolve(null)) },
    $queryRaw: jest.fn(() =>
      input?.dbOk === false
        ? Promise.reject(new Error('db down'))
        : Promise.resolve([{ '?column?': 1 }]),
    ),
  };
  const backup = {
    dashboard: jest.fn(() =>
      Promise.resolve(input?.backup ?? backupDashboard()),
    ),
  };
  const repair = {
    dashboard: jest.fn(() =>
      Promise.resolve(
        input?.repair ?? {
          health: 'OK',
          openFindings: 0,
          openIncidents: 0,
          pendingRepairs: 0,
        },
      ),
    ),
  };
  const monitor = {
    snapshot: jest.fn(
      input?.monitor ?? (() => Promise.resolve(monitorSnapshot())),
    ),
  };
  const integrity = {
    chainStatus: jest.fn(
      input?.chain ?? (() => Promise.resolve(chainStatus())),
    ),
  };
  const drills = {
    summary: jest.fn(
      input?.recovery ?? (() => Promise.resolve(recoverySummary())),
    ),
  };
  const service = new ShieldService(
    prisma as unknown as PrismaService,
    backup as unknown as BackupService,
    repair as unknown as RepairFacade,
    monitor as unknown as MonitorSnapshotService,
    integrity as unknown as ShieldAuditIntegrityService,
    drills as unknown as ShieldRecoveryDrillService,
    { append: jest.fn() } as unknown as AuditService,
    { enqueue: jest.fn() } as unknown as OutboxService,
    { enqueue: jest.fn() } as unknown as JobEnqueueService,
  );
  return { service, prisma, monitor, integrity, drills };
}

describe('ShieldService (non-régression Phase 7)', () => {
  it('agrège les six modules SHIELD dans le tableau de bord', async () => {
    const { service } = harness();

    const dashboard = await service.dashboard(COMPANY);

    expect(dashboard.features.map((f) => f.key)).toEqual([
      'backup',
      'audit',
      'repair',
      'integrity',
      'recovery',
      'health',
    ]);
    expect(dashboard.status).toBe('ok');
    expect(dashboard.audit.hashChain).toBe('enabled');
    expect(dashboard.integrity.headSeq).toBe('12');
    expect(dashboard.integrity.checkpoints).toBe(2);
    expect(dashboard.recovery).toMatchObject({
      total: 2,
      passed: 2,
      failed: 0,
      lastStatus: 'PASS',
      stale: false,
    });
    expect(dashboard.alerts).toHaveLength(0);
  });

  it('alerte quand la récupération est absente et quand les sauvegardes manquent', async () => {
    const { service } = harness({
      backup: backupDashboard({
        counts: { total: 0, verified: 0, failed: 1, locked: 0, restorable: 0 },
        lastBackup: null,
        openRestoreRequests: 1,
      }),
      recovery: () =>
        Promise.resolve(
          recoverySummary({
            lastDrill: null,
            total: 0,
            passed: 0,
            lastPassAt: null,
            stale: true,
          }),
        ),
    });

    const dashboard = await service.dashboard(COMPANY);
    const ids = dashboard.alerts.map((a) => a.id);

    expect(ids).toEqual(
      expect.arrayContaining([
        'backup-failed',
        'backup-none',
        'backup-restore-pending',
        'recovery-drill-missing',
      ]),
    );
    expect(dashboard.status).toBe('attention');
    expect(dashboard.features.find((f) => f.key === 'recovery')?.status).toBe(
      'attention',
    );
  });

  it('reste stable quand le moniteur, la chaîne et les drills sont indisponibles', async () => {
    const { service } = harness({
      monitor: () => Promise.reject(new Error('redis timeout')),
      chain: () => Promise.reject(new Error('chain timeout')),
      recovery: () => Promise.reject(new Error('drill timeout')),
    });

    const dashboard = await service.dashboard(COMPANY);

    expect(dashboard.status).toBe('attention');
    expect(dashboard.audit.hashChain).toBe('not_configured');
    expect(dashboard.integrity.headSeq).toBeNull();
    expect(dashboard.recovery).toMatchObject({
      total: 0,
      lastStatus: null,
      stale: true,
    });
    expect(dashboard.features.find((f) => f.key === 'health')?.status).toBe(
      'attention',
    );
    expect(dashboard.features.find((f) => f.key === 'integrity')?.status).toBe(
      'ok',
    );
  });

  it('rapporte un état sain avec tous les contrôles', async () => {
    const { service } = harness();

    const health = await service.health(COMPANY);

    expect(health.status).toBe('ok');
    const ids = health.checks.map((c) => c.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'shield.api',
        'shield.database',
        'shield.redis',
        'shield.workers',
        'shield.backup',
        'shield.repair',
        'shield.audit',
        'shield.recovery',
        'shield.scan',
      ]),
    );
    expect(health.monitoring).toMatchObject({
      systemMode: 'NORMAL',
      dbOk: true,
      redisOk: true,
      apiP95Ms: 42,
    });
    expect(health.integrity.hashChain).toBe('enabled');
  });

  it('passe en dégradé quand un drill est périmé et en critique si la base tombe', async () => {
    const { service } = harness({
      dbOk: false,
      recovery: () =>
        Promise.resolve(recoverySummary({ lastPassAt: null, stale: true })),
    });

    const health = await service.health(COMPANY);

    expect(health.status).toBe('critical');
    expect(health.checks.find((c) => c.id === 'shield.database')?.status).toBe(
      'critical',
    );
    expect(health.checks.find((c) => c.id === 'shield.recovery')?.status).toBe(
      'warning',
    );
  });
});

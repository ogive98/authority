import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  OUTBOX_EVENT_TYPES,
} from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../audit/outbox.service';
import { BackupService } from '../backup/backup.service';
import { PrismaService } from '../prisma/prisma.service';
import { RepairFacade } from '../repair/repair.facade';
import { JobEnqueueService } from '../thunder-core/jobs/job-enqueue.service';
import type { JobExecutionContext } from '../thunder-core/jobs/job.types';
import { MonitorSnapshotService } from '../thunder-core/observability/monitor-snapshot.service';
import { THUNDER_JOB_TYPES } from '../thunder-core/thunder.constants';
import { SHIELD_PATHS, SHIELD_PHASE } from './shield.constants';
import { attempt } from './core/attempt';
import {
  ShieldAuditIntegrityService,
  type AuditChainStatus,
} from './audit/audit-integrity.service';
import {
  ShieldRecoveryDrillService,
  type RecoverySummary,
} from './recovery/recovery-drill.service';

// Redis/DB probes must never hang the aggregated dashboard or health report.
const MONITOR_TIMEOUT_MS = 4000;

export type ShieldAlert = {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  source: 'backup' | 'repair' | 'shield';
  message: string;
  href: string;
};

export type ShieldFeature = {
  key: 'backup' | 'audit' | 'repair' | 'health' | 'integrity' | 'recovery';
  label: string;
  description: string;
  href: string;
  status: 'ok' | 'attention';
  metric: string;
};

export type ShieldDashboard = {
  module: {
    key: 'shield';
    version: string;
    phase: number;
    phaseLabel: string;
  };
  status: 'ok' | 'attention';
  generatedAt: string;
  documents: {
    tracked: number;
    checksummed: number;
    addedLast7Days: number;
    encryption: string;
  };
  backup: {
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
  };
  audit: {
    events24h: number;
    events7d: number;
    lastEventAt: string | null;
    journal: 'append_only';
    hashChain: string;
  };
  repair: {
    health: string;
    openFindings: number;
    openIncidents: number;
    pendingRepairs: number;
  };
  access: {
    refusedAttempts24h: number;
    journal: 'aud_event';
    note: string;
  };
  keys: {
    mfaEncryption: 'configured' | 'missing';
    licenseSigning: 'configured' | 'missing';
    documentEncryption: string;
    keyRotation: string;
  };
  integrity: {
    journal: 'append_only';
    hashChain: string;
    verifiedBackups: number;
    headSeq: string | null;
    checkpoints: number;
    lastCheckpointAt: string | null;
    note: string;
  };
  recovery: {
    total: number;
    passed: number;
    failed: number;
    lastStatus: 'PASS' | 'FAIL' | null;
    lastAt: string | null;
    lastPassAt: string | null;
    stale: boolean;
  };
  alerts: ShieldAlert[];
  features: ShieldFeature[];
  lastScan: ShieldScanView | null;
};

export type ShieldScanView = {
  id: string;
  status: string;
  createdAt: string;
  finishedAt: string | null;
  resultJson: Prisma.JsonValue | null;
  errorJson: Prisma.JsonValue | null;
};

export type ShieldHealthCheck = {
  id: string;
  label: string;
  status: 'ok' | 'warning' | 'critical';
  message: string;
};

export type ShieldHealthReport = {
  module: { key: 'shield'; version: string; phase: number };
  status: 'ok' | 'degraded' | 'critical';
  checkedAt: string;
  checks: ShieldHealthCheck[];
  monitoring: {
    systemMode: string;
    pressure: { shedP4: boolean; reason?: string };
    cpuUsageRatio: number | null;
    ramUsageRatio: number;
    dbOk: boolean;
    redisConfigured: boolean;
    redisOk: boolean;
    apiP95Ms: number | null;
    outboxLag: number;
    dlq: number;
    jobs: {
      pending: number;
      running: number;
      failed: number;
    };
  } | null;
  integrity: {
    journal: 'append_only';
    hashChain: string;
    documentEncryption: string;
    headSeq: string | null;
    checkpoints: number;
    lastCheckpointAt: string | null;
  };
  lastScan: ShieldScanView | null;
};

function envConfigured(name: string): 'configured' | 'missing' {
  const value = process.env[name];
  return value && value.trim().length > 0 ? 'configured' : 'missing';
}

function ageDays(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const at = new Date(iso).getTime();
  if (!Number.isFinite(at)) return null;
  return (now - at) / 86_400_000;
}

/**
 * SHIELD business logic — aggregates backup, audit, repair and monitoring
 * without duplicating their modules. Heavy scans run as Thunder jobs.
 */
@Injectable()
export class ShieldService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly backup: BackupService,
    private readonly repair: RepairFacade,
    private readonly monitor: MonitorSnapshotService,
    private readonly integrity: ShieldAuditIntegrityService,
    private readonly drills: ShieldRecoveryDrillService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly jobs: JobEnqueueService,
  ) {}

  async dashboard(companyId: string): Promise<ShieldDashboard> {
    const now = Date.now();
    const since24h = new Date(now - 86_400_000);
    const since7d = new Date(now - 7 * 86_400_000);

    const [
      backup,
      repair,
      documentsTracked,
      documentsChecksummed,
      documentsLast7Days,
      audit24h,
      audit7d,
      refused24h,
      lastAuditEvent,
      lastScan,
      monitorAttempt,
      chainAttempt,
      recoveryAttempt,
    ] = await Promise.all([
      this.backup.dashboard(companyId),
      this.repair.dashboard(companyId),
      this.prisma.coreFile.count({ where: { companyId, deletedAt: null } }),
      this.prisma.coreFile.count({
        where: { companyId, deletedAt: null, checksum: { not: null } },
      }),
      this.prisma.coreFile.count({
        where: { companyId, deletedAt: null, createdAt: { gte: since7d } },
      }),
      this.prisma.audEvent.count({
        where: { companyId, occurredAt: { gte: since24h } },
      }),
      this.prisma.audEvent.count({
        where: { companyId, occurredAt: { gte: since7d } },
      }),
      this.prisma.audEvent.count({
        where: {
          companyId,
          occurredAt: { gte: since24h },
          OR: [
            { action: { contains: 'denied' } },
            { action: { contains: 'forbidden' } },
            { action: { contains: 'refused' } },
          ],
        },
      }),
      this.prisma.audEvent.findFirst({
        where: { companyId },
        orderBy: { occurredAt: 'desc' },
        select: { occurredAt: true },
      }),
      this.latestScan(companyId),
      attempt(this.monitor.snapshot(), MONITOR_TIMEOUT_MS),
      attempt(this.integrity.chainStatus(companyId), MONITOR_TIMEOUT_MS),
      attempt(this.drills.summary(companyId, now), MONITOR_TIMEOUT_MS),
    ]);

    const snapshot = monitorAttempt.ok ? monitorAttempt.value : null;
    const chain = chainAttempt.ok ? chainAttempt.value : null;
    const recovery = recoveryAttempt.ok ? recoveryAttempt.value : null;
    const healthAttention =
      !snapshot ||
      !snapshot.workers.enabled ||
      snapshot.pressure.shedP4 ||
      (snapshot.redis.configured && !snapshot.redis.ok);

    const alerts = this.buildAlerts({
      backup,
      repair,
      lastScan,
      chain,
      recovery,
      now,
    });

    return {
      module: {
        key: 'shield',
        version: '1.0.0',
        phase: SHIELD_PHASE.current,
        phaseLabel: SHIELD_PHASE.label,
      },
      status:
        alerts.some((a) => a.severity === 'warning') || healthAttention
          ? 'attention'
          : 'ok',
      generatedAt: new Date(now).toISOString(),
      documents: {
        tracked: documentsTracked,
        checksummed: documentsChecksummed,
        addedLast7Days: documentsLast7Days,
        encryption: SHIELD_PHASE.documentEncryption,
      },
      backup: {
        counts: backup.counts,
        lastBackup: backup.lastBackup,
        lastVerified: backup.lastVerified,
        openRestoreRequests: backup.openRestoreRequests,
        schedule: backup.schedule,
      },
      audit: {
        events24h: audit24h,
        events7d: audit7d,
        lastEventAt: lastAuditEvent?.occurredAt.toISOString() ?? null,
        journal: 'append_only',
        hashChain: chain?.enabled ? 'enabled' : 'not_configured',
      },
      repair: {
        health: repair.health,
        openFindings: repair.openFindings,
        openIncidents: repair.openIncidents,
        pendingRepairs: repair.pendingRepairs,
      },
      access: {
        refusedAttempts24h: refused24h,
        journal: 'aud_event',
        note: 'Les refus sont lus dans le journal append-only; traçage fin activé en phase 4.',
      },
      keys: {
        mfaEncryption: envConfigured('AUTHORITY_MFA_ENCRYPTION_KEY'),
        licenseSigning: envConfigured('AUTHORITY_LICENSE_DEV_SIGNING_KEY'),
        documentEncryption: SHIELD_PHASE.documentEncryption,
        keyRotation: SHIELD_PHASE.keyRotation,
      },
      integrity: {
        journal: 'append_only',
        hashChain: chain?.enabled ? 'enabled' : 'not_configured',
        verifiedBackups: backup.counts.verified,
        headSeq: chain?.headSeq ?? null,
        checkpoints: chain?.checkpoints ?? 0,
        lastCheckpointAt: chain?.lastCheckpointAt ?? null,
        note: chain
          ? 'Vérifiez la chaîne via /shield/audit/verify; les checkpoints sont signés Ed25519.'
          : 'État de la chaîne indisponible.',
      },
      recovery: {
        total: recovery?.total ?? 0,
        passed: recovery?.passed ?? 0,
        failed: recovery?.failed ?? 0,
        lastStatus: recovery?.lastDrill?.status ?? null,
        lastAt: recovery?.lastDrill?.startedAt ?? null,
        lastPassAt: recovery?.lastPassAt ?? null,
        stale: recovery?.stale ?? true,
      },
      alerts,
      features: [
        {
          key: 'backup',
          label: 'Sauvegardes',
          description: 'Artefacts, vérification, restauration double contrôle',
          href: SHIELD_PATHS.backup,
          status: backup.counts.failed > 0 ? 'attention' : 'ok',
          metric: `${backup.counts.total} artefact(s) · ${backup.counts.verified} vérifié(s)`,
        },
        {
          key: 'audit',
          label: 'Journal d’audit',
          description: 'Consultation, recherche, export CSV',
          href: SHIELD_PATHS.audit,
          status: 'ok',
          metric: `${audit24h} événement(s) sur 24 h`,
        },
        {
          key: 'repair',
          label: 'Diagnostic & réparation',
          description: 'Scan L0–L4, plans, exécution allowlistée',
          href: SHIELD_PATHS.repair,
          status: repair.openFindings > 0 ? 'attention' : 'ok',
          metric: `${repair.openFindings} constat(s) ouvert(s)`,
        },
        {
          key: 'integrity',
          label: 'Intégrité forensique',
          description: 'Chaîne de hachage, vérification, checkpoints signés',
          href: SHIELD_PATHS.integrity,
          status:
            chain && chain.enabled && chain.checkpoints === 0
              ? 'attention'
              : 'ok',
          metric: chain
            ? chain.enabled
              ? `${chain.headSeq} événement(s) chaîné(s) · ${chain.checkpoints} checkpoint(s)`
              : 'Aucun événement chaîné pour l’instant'
            : 'État indisponible',
        },
        {
          key: 'recovery',
          label: 'Tests de récupération',
          description: 'Répétition de restauration non destructive, historique',
          href: SHIELD_PATHS.recovery,
          status:
            recovery && !recovery.stale && recovery.lastDrill?.status === 'PASS'
              ? 'ok'
              : 'attention',
          metric: recovery
            ? recovery.total === 0
              ? 'Aucun drill exécuté'
              : `${recovery.passed}/${recovery.total} réussi(s) · dernier ${
                  recovery.lastDrill?.status ?? '—'
                }`
            : 'État indisponible',
        },
        {
          key: 'health',
          label: 'État logiciel',
          description: 'DB, Redis, files Thunder, ressources, intégrité',
          href: SHIELD_PATHS.health,
          status:
            healthAttention ||
            backup.counts.failed > 0 ||
            repair.openIncidents > 0
              ? 'attention'
              : 'ok',
          metric: snapshot
            ? `Workers ${snapshot.workers.enabled ? 'actifs' : 'inactifs'} · CPU · RAM · DB · Redis`
            : 'CPU · RAM · DB · Redis · workers',
        },
      ],
      lastScan,
    };
  }

  async health(companyId: string): Promise<ShieldHealthReport> {
    const checkedAt = new Date().toISOString();

    const [
      db,
      backupResult,
      repairResult,
      monitorResult,
      scanResult,
      chainResult,
      recoveryResult,
    ] = await Promise.all([
      attempt(this.prisma.$queryRaw`SELECT 1`),
      attempt(this.backup.dashboard(companyId)),
      attempt(this.repair.dashboard(companyId)),
      attempt(this.monitor.snapshot(), MONITOR_TIMEOUT_MS),
      attempt(this.latestScan(companyId)),
      attempt(this.integrity.chainStatus(companyId), MONITOR_TIMEOUT_MS),
      attempt(this.drills.summary(companyId), MONITOR_TIMEOUT_MS),
    ]);
    const chain = chainResult.ok ? chainResult.value : null;
    const recovery = recoveryResult.ok ? recoveryResult.value : null;

    const checks: ShieldHealthCheck[] = [
      {
        id: 'shield.api',
        label: 'API SHIELD',
        status: 'ok',
        message: 'Contrôleur SHIELD disponible',
      },
      {
        id: 'shield.database',
        label: 'Base de données',
        status: db.ok ? 'ok' : 'critical',
        message: db.ok ? 'PostgreSQL répond' : `PostgreSQL: ${db.error}`,
      },
    ];

    if (monitorResult.ok) {
      const snap = monitorResult.value;
      checks.push({
        id: 'shield.redis',
        label: 'Redis / files Thunder',
        status: !snap.redis.configured
          ? 'ok'
          : snap.redis.ok
            ? 'ok'
            : 'warning',
        message: !snap.redis.configured
          ? 'Redis non configuré (mode local, workers désactivés)'
          : snap.redis.ok
            ? 'Redis répond'
            : 'Redis indisponible',
      });
      checks.push({
        id: 'shield.workers',
        label: 'Workers Thunder',
        status:
          snap.pressure.shedP4 || !snap.workers.enabled ? 'warning' : 'ok',
        message: snap.pressure.shedP4
          ? `Charge élevée — files ops délestées${snap.pressure.reason ? ` (${snap.pressure.reason})` : ''}`
          : snap.workers.enabled
            ? `Workers actifs · mode ${snap.systemMode}`
            : 'Workers inactifs (Redis absent ou désactivés)',
      });
    } else {
      checks.push(
        {
          id: 'shield.redis',
          label: 'Redis / files Thunder',
          status: 'warning',
          message: `Snapshot indisponible: ${monitorResult.error}`,
        },
        {
          id: 'shield.workers',
          label: 'Workers Thunder',
          status: 'warning',
          message: 'État des workers non vérifiable',
        },
      );
    }

    if (backupResult.ok) {
      const b = backupResult.value;
      const lastBackupAgeDays = ageDays(b.lastBackup?.createdAt, Date.now());
      let status: ShieldHealthCheck['status'] = 'ok';
      let message = `${b.counts.total} artefact(s), ${b.counts.verified} vérifié(s)`;
      if (b.counts.failed > 0) {
        status = 'warning';
        message = `${b.counts.failed} sauvegarde(s) en échec`;
      } else if (!b.lastBackup) {
        status = 'warning';
        message = 'Aucune sauvegarde enregistrée';
      } else if (lastBackupAgeDays !== null && lastBackupAgeDays > 7) {
        status = 'warning';
        message = `Dernière sauvegarde il y a ${Math.floor(lastBackupAgeDays)} jour(s)`;
      }
      checks.push({
        id: 'shield.backup',
        label: 'Sauvegardes',
        status,
        message,
      });
    } else {
      checks.push({
        id: 'shield.backup',
        label: 'Sauvegardes',
        status: 'warning',
        message: `État des sauvegardes indisponible: ${backupResult.error}`,
      });
    }

    if (repairResult.ok) {
      const r = repairResult.value;
      checks.push({
        id: 'shield.repair',
        label: 'Diagnostic',
        status: r.openFindings > 0 || r.openIncidents > 0 ? 'warning' : 'ok',
        message: `${r.openFindings} constat(s), ${r.openIncidents} incident(s) ouvert(s)`,
      });
    } else {
      checks.push({
        id: 'shield.repair',
        label: 'Diagnostic',
        status: 'warning',
        message: `Diagnostic indisponible: ${repairResult.error}`,
      });
    }

    checks.push({
      id: 'shield.audit',
      label: 'Journal d’audit',
      status: 'ok',
      message: chain?.enabled
        ? `Chaîne active — ${chain.headSeq} événement(s) chaîné(s), ${chain.checkpoints} checkpoint(s)`
        : 'Journal append-only · aucun événement chaîné pour l’instant',
    });
    checks.push({
      id: 'shield.recovery',
      label: 'Tests de récupération',
      status: recovery && !recovery.stale ? 'ok' : 'warning',
      message: recovery
        ? recovery.total === 0
          ? 'Aucun drill de récupération exécuté'
          : `Dernier drill ${recovery.lastDrill?.status ?? '—'} · ${recovery.passed}/${recovery.total} réussi(s)${
              recovery.stale ? ' · plus de 90 jours sans succès' : ''
            }`
        : 'Historique de récupération indisponible',
    });

    const lastScan = scanResult.ok ? scanResult.value : null;
    checks.push({
      id: 'shield.scan',
      label: 'Dernier scan SHIELD',
      status: lastScan?.status === 'FAILED' ? 'warning' : 'ok',
      message: lastScan
        ? `${lastScan.status} — ${lastScan.finishedAt ?? lastScan.createdAt}`
        : 'Aucun scan exécuté',
    });

    const status: ShieldHealthReport['status'] = checks.some(
      (c) => c.status === 'critical',
    )
      ? 'critical'
      : checks.some((c) => c.status === 'warning')
        ? 'degraded'
        : 'ok';

    const monitoring = monitorResult.ok
      ? {
          systemMode: monitorResult.value.systemMode,
          pressure: monitorResult.value.pressure,
          cpuUsageRatio: monitorResult.value.cpu.usageRatio,
          ramUsageRatio: monitorResult.value.ram.usageRatio,
          dbOk: monitorResult.value.db.ok,
          redisConfigured: monitorResult.value.redis.configured,
          redisOk: monitorResult.value.redis.ok,
          apiP95Ms: monitorResult.value.api.p95Ms,
          outboxLag: monitorResult.value.events.outboxLag,
          dlq: monitorResult.value.jobs.dlq,
          jobs: {
            pending: monitorResult.value.jobs.pending,
            running: monitorResult.value.jobs.running,
            failed: monitorResult.value.jobs.failed,
          },
        }
      : null;

    return {
      module: {
        key: 'shield',
        version: '1.0.0',
        phase: SHIELD_PHASE.current,
      },
      status,
      checkedAt,
      checks,
      monitoring,
      integrity: {
        journal: 'append_only',
        hashChain: chain?.enabled ? 'enabled' : 'not_configured',
        documentEncryption: SHIELD_PHASE.documentEncryption,
        headSeq: chain?.headSeq ?? null,
        checkpoints: chain?.checkpoints ?? 0,
        lastCheckpointAt: chain?.lastCheckpointAt ?? null,
      },
      lastScan,
    };
  }

  latestScan(companyId: string): Promise<ShieldScanView | null> {
    return this.prisma.thunderJob
      .findFirst({
        where: {
          companyId,
          jobType: THUNDER_JOB_TYPES.shieldHealthScan,
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          createdAt: true,
          finishedAt: true,
          resultJson: true,
          errorJson: true,
        },
      })
      .then((row) =>
        row
          ? {
              id: row.id,
              status: row.status,
              createdAt: row.createdAt.toISOString(),
              finishedAt: row.finishedAt?.toISOString() ?? null,
              resultJson: row.resultJson,
              errorJson: row.errorJson,
            }
          : null,
      );
  }

  requestHealthScan(input: {
    companyId: string;
    userId?: string;
    idempotencyKey?: string;
    correlationId?: string;
  }) {
    const idempotencyKey =
      input.idempotencyKey?.trim() || `shield.scan:${randomUUID()}`;
    return this.jobs.enqueue({
      jobType: THUNDER_JOB_TYPES.shieldHealthScan,
      companyId: input.companyId,
      queue: 'ops',
      priority: 3,
      idempotencyKey,
      // Stable payload: replaying a key must return the same job, not a 409.
      payload: { scanSource: 'shield.manual' },
      userId: input.userId,
      correlationId: input.correlationId,
    });
  }

  /** Thunder handler — runs the health aggregation and journals the result. */
  async runHealthScanJob(
    context: JobExecutionContext,
  ): Promise<Prisma.InputJsonValue> {
    if (!context.companyId) {
      throw new Error('SHIELD health scan requires a companyId');
    }
    const companyId = context.companyId;
    const report = await this.health(companyId);
    const failing = report.checks.filter((c) => c.status !== 'ok');

    await this.prisma.$transaction(async (tx) => {
      await this.audit.append(tx, {
        companyId,
        actorUserId: context.context.userId,
        action: AUDIT_ACTIONS.shieldScanCompleted,
        entityType: AUDIT_ENTITY_TYPES.shieldScan,
        entityId: context.jobId,
        afterJson: {
          status: report.status,
          checks: report.checks.length,
          failingChecks: failing.map((c) => c.id),
        },
        correlationId: context.context.correlationId,
        mode: 'system',
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'shield_scan',
        aggregateId: context.jobId,
        eventType: OUTBOX_EVENT_TYPES.shieldScanCompleted,
        payloadJson: {
          scanId: context.jobId,
          status: report.status,
          failingChecks: failing.map((c) => c.id),
          checkedAt: report.checkedAt,
        },
      });
    });

    return report;
  }

  private buildAlerts(input: {
    backup: Awaited<ReturnType<BackupService['dashboard']>>;
    repair: Awaited<ReturnType<RepairFacade['dashboard']>>;
    lastScan: ShieldScanView | null;
    chain: AuditChainStatus | null;
    recovery: RecoverySummary | null;
    now: number;
  }): ShieldAlert[] {
    const { backup, repair, lastScan, chain, recovery, now } = input;
    const alerts: ShieldAlert[] = [];

    if (backup.counts.failed > 0) {
      alerts.push({
        id: 'backup-failed',
        severity: 'warning',
        source: 'backup',
        message: `${backup.counts.failed} sauvegarde(s) en échec`,
        href: SHIELD_PATHS.backup,
      });
    }
    if (backup.openRestoreRequests > 0) {
      alerts.push({
        id: 'backup-restore-pending',
        severity: 'info',
        source: 'backup',
        message: `${backup.openRestoreRequests} restauration(s) en attente de double contrôle`,
        href: SHIELD_PATHS.backup,
      });
    }
    if (!backup.lastBackup) {
      alerts.push({
        id: 'backup-none',
        severity: 'warning',
        source: 'backup',
        message: 'Aucune sauvegarde enregistrée',
        href: SHIELD_PATHS.backup,
      });
    } else {
      const days = ageDays(backup.lastBackup.createdAt, now);
      if (days !== null && days > 7) {
        alerts.push({
          id: 'backup-stale',
          severity: 'warning',
          source: 'backup',
          message: `Dernière sauvegarde il y a ${Math.floor(days)} jour(s)`,
          href: SHIELD_PATHS.backup,
        });
      }
    }
    if (repair.openFindings > 0) {
      alerts.push({
        id: 'repair-findings',
        severity: 'warning',
        source: 'repair',
        message: `${repair.openFindings} constat(s) de diagnostic ouvert(s)`,
        href: SHIELD_PATHS.repair,
      });
    }
    if (repair.openIncidents > 0) {
      alerts.push({
        id: 'repair-incidents',
        severity: 'warning',
        source: 'repair',
        message: `${repair.openIncidents} incident(s) de diagnostic ouvert(s)`,
        href: SHIELD_PATHS.repair,
      });
    }
    if (lastScan?.status === 'FAILED') {
      alerts.push({
        id: 'scan-failed',
        severity: 'warning',
        source: 'shield',
        message: 'Le dernier scan SHIELD a échoué',
        href: SHIELD_PATHS.health,
      });
    }
    if (chain && chain.enabled && chain.checkpoints === 0) {
      alerts.push({
        id: 'audit-checkpoint-missing',
        severity: 'info',
        source: 'shield',
        message: 'Aucun checkpoint signé du journal d’audit',
        href: SHIELD_PATHS.integrity,
      });
    }
    if (
      chain &&
      chain.enabled &&
      chain.lastCheckpointAt &&
      (ageDays(chain.lastCheckpointAt, now) ?? 0) > 30
    ) {
      alerts.push({
        id: 'audit-checkpoint-stale',
        severity: 'warning',
        source: 'shield',
        message: 'Dernier checkpoint d’audit il y a plus de 30 jours',
        href: SHIELD_PATHS.integrity,
      });
    }
    if (recovery) {
      if (recovery.total === 0) {
        alerts.push({
          id: 'recovery-drill-missing',
          severity: 'info',
          source: 'shield',
          message: 'Aucun test de récupération exécuté',
          href: SHIELD_PATHS.recovery,
        });
      } else if (recovery.lastDrill?.status === 'FAIL') {
        alerts.push({
          id: 'recovery-drill-failed',
          severity: 'warning',
          source: 'shield',
          message: 'Le dernier test de récupération a échoué',
          href: SHIELD_PATHS.recovery,
        });
      } else if (recovery.stale) {
        alerts.push({
          id: 'recovery-drill-stale',
          severity: 'warning',
          source: 'shield',
          message: 'Aucun test de récupération réussi depuis 90 jours',
          href: SHIELD_PATHS.recovery,
        });
      }
    }

    return alerts;
  }
}

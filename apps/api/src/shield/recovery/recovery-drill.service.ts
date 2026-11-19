import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { BckBackupStatus } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { BACKUP_LOCAL_ROOT } from '../../backup/backup.constants';

const AUDIT_DRILL = 'shield.recovery.drill';
const AUDIT_ENTITY = 'shd_recovery_drill';
const FORMAT_SNIFF_BYTES = 4096;

type ArtifactDigest = {
  sizeBytes: number;
  sha256: string;
  head: Buffer;
};

/** Streams the artifact once: SHA-256 + size + format sniff, without buffering it. */
function digestArtifact(absolutePath: string): Promise<ArtifactDigest> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    let sizeBytes = 0;
    let head = Buffer.alloc(0);
    const stream = createReadStream(absolutePath);
    stream.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      sizeBytes += buf.byteLength;
      if (head.byteLength < FORMAT_SNIFF_BYTES) {
        head = Buffer.concat([
          head,
          buf.subarray(0, FORMAT_SNIFF_BYTES - head.byteLength),
        ]);
      }
      hash.update(buf);
    });
    stream.on('error', reject);
    stream.on('end', () =>
      resolve({ sizeBytes, sha256: hash.digest('hex'), head }),
    );
  });
}

function sniffDumpFormat(head: Buffer): 'pg_dump' | 'logical_company' | null {
  if (head.subarray(0, 5).toString('utf8') === 'PGDMP') return 'pg_dump';
  const text = head.toString('utf8');
  if (
    text.includes('"format"') &&
    text.includes('"authority.logical_dump.v1"')
  ) {
    return 'logical_company';
  }
  return null;
}

export type RecoveryDrillCheckStatus = 'ok' | 'warn' | 'fail' | 'skipped';

export type RecoveryDrillCheck = {
  id: string;
  label: string;
  status: RecoveryDrillCheckStatus;
  detail: string;
};

export type RecoveryDrillView = {
  id: string;
  backupId: string | null;
  backupLabel: string | null;
  status: 'PASS' | 'FAIL';
  checks: RecoveryDrillCheck[];
  durationMs: number;
  startedAt: string;
  finishedAt: string | null;
};

export type RecoverySummary = {
  lastDrill: RecoveryDrillView | null;
  total: number;
  passed: number;
  failed: number;
  lastPassAt: string | null;
  stale: boolean;
};

/** Répétition de restauration non destructive (Phase 6). */
@Injectable()
export class ShieldRecoveryDrillService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async runDrill(input: {
    companyId: string;
    actorUserId: string;
    backupId?: string;
  }): Promise<RecoveryDrillView> {
    const backup = await this.pickBackup(input.companyId, input.backupId);
    if (!backup) throw new Error('SHIELD.RECOVERY_NO_BACKUP');

    const startedAt = new Date();
    const checks: RecoveryDrillCheck[] = [];

    let digest: ArtifactDigest | null = null;
    if (!backup.artifactPath) {
      checks.push({
        id: 'artifact_present',
        label: 'Artefact présent',
        status: 'fail',
        detail: 'Sauvegarde sans artefact sur disque',
      });
    } else {
      try {
        digest = await digestArtifact(
          join(process.cwd(), BACKUP_LOCAL_ROOT, backup.artifactPath),
        );
        checks.push({
          id: 'artifact_present',
          label: 'Artefact présent',
          status: 'ok',
          detail: `${digest.sizeBytes} octet(s) — lu en flux`,
        });
      } catch {
        checks.push({
          id: 'artifact_present',
          label: 'Artefact présent',
          status: 'fail',
          detail: 'Fichier introuvable sur disque',
        });
      }
    }

    if (!digest) {
      checks.push({
        id: 'checksum',
        label: 'Empreinte SHA-256',
        status: 'skipped',
        detail: 'Artefact indisponible',
      });
      checks.push({
        id: 'format',
        label: 'Format restaurable',
        status: 'skipped',
        detail: 'Artefact indisponible',
      });
    } else {
      const checksumOk = digest.sha256 === backup.checksumSha256;
      checks.push({
        id: 'checksum',
        label: 'Empreinte SHA-256',
        status: checksumOk ? 'ok' : 'fail',
        detail: checksumOk
          ? 'Empreinte conforme'
          : 'Empreinte recalculée différente du manifeste',
      });
      const format = checksumOk ? sniffDumpFormat(digest.head) : null;
      checks.push({
        id: 'format',
        label: 'Format restaurable',
        status: format ? 'ok' : 'fail',
        detail: format
          ? `Format détecté: ${format}`
          : checksumOk
            ? 'Format inconnu'
            : 'Empreinte non conforme — format non validé',
      });
    }

    checks.push({
      id: 'manifest',
      label: 'Manifeste',
      status: backup.manifest ? 'ok' : 'warn',
      detail: backup.manifest
        ? `Schéma ${backup.manifest.schemaVersion} · app ${backup.manifest.applicationVersion}`
        : 'Aucun manifeste rattaché (sauvegarde antérieure)',
    });

    const restorable =
      backup.restorable &&
      (backup.status === BckBackupStatus.VERIFIED ||
        backup.status === BckBackupStatus.LOCKED);
    checks.push({
      id: 'restorable',
      label: 'Sauvegarde restaurable',
      status: restorable ? 'ok' : 'fail',
      detail: restorable
        ? `Statut ${backup.status}`
        : `Statut ${backup.status} non restaurable`,
    });

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.push({
        id: 'database_reachable',
        label: 'Base de données joignable',
        status: 'ok',
        detail: 'PostgreSQL répond en lecture',
      });
    } catch (error) {
      checks.push({
        id: 'database_reachable',
        label: 'Base de données joignable',
        status: 'fail',
        detail:
          error instanceof Error ? error.message : 'PostgreSQL injoignable',
      });
    }

    const status: RecoveryDrillView['status'] = checks.some(
      (check) => check.status === 'fail',
    )
      ? 'FAIL'
      : 'PASS';
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.shdRecoveryDrill.create({
        data: {
          companyId: input.companyId,
          backupId: backup.id,
          status,
          checksJson: { checks, durationMs },
          startedAt,
          finishedAt,
          createdByUserId: input.actorUserId,
        },
      });
      await this.audit.append(tx, {
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        action: AUDIT_DRILL,
        entityType: AUDIT_ENTITY,
        entityId: row.id,
        afterJson: {
          backupId: backup.id,
          status,
          failedChecks: checks
            .filter((check) => check.status === 'fail')
            .map((check) => check.id),
        },
      });
      return row;
    });

    return {
      id: created.id,
      backupId: backup.id,
      backupLabel: backup.label ?? null,
      status,
      checks,
      durationMs,
      startedAt: created.startedAt.toISOString(),
      finishedAt: created.finishedAt?.toISOString() ?? null,
    };
  }

  async listDrills(
    companyId: string,
    limit = 20,
  ): Promise<RecoveryDrillView[]> {
    const rows = await this.prisma.shdRecoveryDrill.findMany({
      where: { companyId },
      orderBy: { startedAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 100),
    });
    return rows.map((row) => this.toView(row));
  }

  async summary(companyId: string, now = Date.now()): Promise<RecoverySummary> {
    const [total, passed, failed, last, lastPass] = await Promise.all([
      this.prisma.shdRecoveryDrill.count({ where: { companyId } }),
      this.prisma.shdRecoveryDrill.count({
        where: { companyId, status: 'PASS' },
      }),
      this.prisma.shdRecoveryDrill.count({
        where: { companyId, status: 'FAIL' },
      }),
      this.prisma.shdRecoveryDrill.findFirst({
        where: { companyId },
        orderBy: { startedAt: 'desc' },
      }),
      this.prisma.shdRecoveryDrill.findFirst({
        where: { companyId, status: 'PASS' },
        orderBy: { startedAt: 'desc' },
        select: { finishedAt: true, startedAt: true },
      }),
    ]);
    const lastPassAt = lastPass?.finishedAt ?? lastPass?.startedAt ?? null;
    const stale = !lastPassAt || now - lastPassAt.getTime() > 90 * 86_400_000;
    return {
      lastDrill: last ? this.toView(last) : null,
      total,
      passed,
      failed,
      lastPassAt: lastPassAt?.toISOString() ?? null,
      stale,
    };
  }

  private async pickBackup(companyId: string, backupId?: string) {
    const include = { manifest: true } as const;
    if (backupId) {
      return this.prisma.bckBackup.findFirst({
        where: { id: backupId, companyId, deletedAt: null },
        include,
      });
    }
    return this.prisma.bckBackup.findFirst({
      where: {
        companyId,
        deletedAt: null,
        status: { in: [BckBackupStatus.VERIFIED, BckBackupStatus.LOCKED] },
        artifactPath: { not: null },
      },
      orderBy: { createdAt: 'desc' },
      include,
    });
  }

  private toView(row: {
    id: string;
    backupId: string | null;
    status: string;
    checksJson: unknown;
    startedAt: Date;
    finishedAt: Date | null;
  }): RecoveryDrillView {
    const payload = (row.checksJson ?? {}) as {
      checks?: RecoveryDrillCheck[];
      durationMs?: number;
    };
    return {
      id: row.id,
      backupId: row.backupId,
      backupLabel: null,
      status: row.status === 'FAIL' ? 'FAIL' : 'PASS',
      checks: payload.checks ?? [],
      durationMs: payload.durationMs ?? 0,
      startedAt: row.startedAt.toISOString(),
      finishedAt: row.finishedAt?.toISOString() ?? null,
    };
  }
}

import type { Prisma } from '@prisma/client';
import type { JobExecutionContext } from '../thunder-core/jobs/job.types';

export type SpecificFoldersRunResult = {
  backupId: string;
  status: string;
  filesCount?: number;
  sizeBytes?: number;
  checksumSha256?: string;
  skipped?: boolean;
};

type SpecificFoldersRunner = (
  companyId: string,
  backupId: string,
  opts?: { correlationId?: string },
) => Promise<SpecificFoldersRunResult>;

export type SpecificFoldersAutoRunResult = {
  backupId: string;
};

type SpecificFoldersAutoRunner = (
  companyId: string,
  opts?: { correlationId?: string },
) => Promise<SpecificFoldersAutoRunResult>;

let runner: SpecificFoldersRunner | null = null;
let autoRunner: SpecificFoldersAutoRunner | null = null;

export function bindBackupSpecificFoldersRunner(
  fn: SpecificFoldersRunner,
): void {
  runner = fn;
}

export function bindBackupSpecificFoldersAutoRunner(
  fn: SpecificFoldersAutoRunner,
): void {
  autoRunner = fn;
}

export async function executeBackupSpecificFoldersAutoJob(
  context: JobExecutionContext,
): Promise<Prisma.InputJsonValue> {
  if (!autoRunner) {
    throw new Error('Backup specific-folders auto runner not bound');
  }
  const companyId = context.companyId;
  if (!companyId) {
    throw new Error('companyId required for backup.specificFolders.auto.v1');
  }
  const result = await autoRunner(companyId, {
    correlationId: context.context.correlationId,
  });
  return { ...result, thunderJobId: context.jobId };
}

export async function executeBackupSpecificFoldersJob(
  context: JobExecutionContext,
): Promise<Prisma.InputJsonValue> {
  if (!runner) {
    throw new Error('Backup specific-folders runner not bound');
  }
  const companyId = context.companyId;
  if (!companyId) {
    throw new Error('companyId required for backup.specificFolders.create.v1');
  }
  const backupId =
    typeof context.payload?.backupId === 'string'
      ? context.payload.backupId
      : null;
  if (!backupId) {
    throw new Error('backupId required in payload');
  }
  const result = await runner(companyId, backupId, {
    correlationId: context.context.correlationId,
  });
  return {
    ...result,
    thunderJobId: context.jobId,
  };
}

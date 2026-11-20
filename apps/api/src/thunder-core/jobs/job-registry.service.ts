import { Injectable } from '@nestjs/common';
import {
  THUNDER_DEPENDENCY_KEYS,
  THUNDER_JOB_TYPES,
  THUNDER_QUEUE_FAMILIES,
  type ThunderQueueFamily,
} from '../thunder.constants';
import type {
  JobHandler,
  JobRegisterOptions,
  RegisteredJobHandler,
} from './job.types';
import {
  executeFailFatalJob,
  executeFailRetryableJob,
  executeFailTimeoutJob,
} from './processors/fail.processor';
import { executeBreakerGuardedJob } from './processors/breaker-guarded.processor';
import { executeHelloJob } from './processors/hello.processor';
import {
  executeCriticalPingJob,
  executeImportBulkJob,
  executeModuleGatedJob,
} from './processors/resource.processor';
import { executeBackupRetentionJob } from '../../backup/backup-retention.runner';
import { executeBackupAutoCreateJob } from '../../backup/backup-auto.runner';
import {
  executeBackupSpecificFoldersAutoJob,
  executeBackupSpecificFoldersJob,
} from '../../backup/backup-specific-folders.runner';
import { executeInventoryDailyLotsJob } from '../../inventory/inventory-daily-lots.runner';

@Injectable()
export class JobRegistryService {
  private readonly handlers = new Map<string, RegisteredJobHandler>();

  constructor() {
    this.register(THUNDER_JOB_TYPES.hello, 'ops', executeHelloJob);
    this.register(
      THUNDER_JOB_TYPES.failRetryable,
      'ops',
      executeFailRetryableJob,
    );
    this.register(THUNDER_JOB_TYPES.failFatal, 'ops', executeFailFatalJob);
    this.register(THUNDER_JOB_TYPES.failTimeout, 'ops', executeFailTimeoutJob);
    this.register(
      THUNDER_JOB_TYPES.breakerGuarded,
      'ops',
      executeBreakerGuardedJob,
      { dependencyKey: THUNDER_DEPENDENCY_KEYS.externalApiStub },
    );
    this.register(
      THUNDER_JOB_TYPES.criticalPing,
      'critical',
      executeCriticalPingJob,
    );
    this.register(THUNDER_JOB_TYPES.importBulk, 'import', executeImportBulkJob);
    this.register(THUNDER_JOB_TYPES.moduleGated, 'ops', executeModuleGatedJob, {
      moduleKey: 'inventory',
    });
    this.register(
      THUNDER_JOB_TYPES.backupRetentionRun,
      'ops',
      executeBackupRetentionJob,
      { moduleKey: 'backup' },
    );
    this.register(
      THUNDER_JOB_TYPES.backupAutoCreate,
      'ops',
      executeBackupAutoCreateJob,
      { moduleKey: 'backup' },
    );
    this.register(
      THUNDER_JOB_TYPES.backupSpecificFoldersCreate,
      'ops',
      executeBackupSpecificFoldersJob,
      { moduleKey: 'backup' },
    );
    this.register(
      THUNDER_JOB_TYPES.backupSpecificFoldersAuto,
      'ops',
      executeBackupSpecificFoldersAutoJob,
      { moduleKey: 'backup' },
    );
    this.register(
      THUNDER_JOB_TYPES.inventoryDailyLots,
      'ops',
      executeInventoryDailyLotsJob,
      { moduleKey: 'inventory' },
    );
  }

  register(
    jobType: string,
    queue: ThunderQueueFamily,
    handler: JobHandler,
    opts?: JobRegisterOptions | string,
  ): void {
    const normalized: JobRegisterOptions =
      typeof opts === 'string' ? { dependencyKey: opts } : (opts ?? {});
    this.handlers.set(jobType, {
      queue,
      handler,
      dependencyKey: normalized.dependencyKey,
      moduleKey: normalized.moduleKey,
    });
  }

  get(jobType: string): RegisteredJobHandler | undefined {
    return this.handlers.get(jobType);
  }

  unregister(jobType: string): void {
    this.handlers.delete(jobType);
  }

  getQueuesInUse(): ThunderQueueFamily[] {
    const queues = new Set<ThunderQueueFamily>();
    for (const entry of this.handlers.values()) {
      queues.add(entry.queue);
    }
    return THUNDER_QUEUE_FAMILIES.filter((queue) => queues.has(queue));
  }
}

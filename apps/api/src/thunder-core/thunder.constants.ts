export const THUNDER_JOB_TYPES = {
  hello: 'thunder.hello.v1',
  failRetryable: 'thunder.fail.retryable.v1',
  failFatal: 'thunder.fail.fatal.v1',
  failTimeout: 'thunder.fail.timeout.v1',
  breakerGuarded: 'thunder.breaker-guarded.v1',
  criticalPing: 'thunder.critical.ping.v1',
  importBulk: 'thunder.import.bulk.v1',
  moduleGated: 'thunder.module-gated.v1',
  backupRetentionRun: 'backup.retention.run.v1',
  backupAutoCreate: 'backup.auto.create.v1',
  backupSpecificFoldersCreate: 'backup.specificFolders.create.v1',
  backupSpecificFoldersAuto: 'backup.specificFolders.auto.v1',
  inventoryDailyLots: 'inventory.dailyLots.generate.v1',
  shieldHealthScan: 'shield.health.scan.v1',
} as const;

export const THUNDER_DEPENDENCY_KEYS = {
  externalApiStub: 'external_api_stub',
} as const;

export type ThunderJobType =
  (typeof THUNDER_JOB_TYPES)[keyof typeof THUNDER_JOB_TYPES];

export const THUNDER_QUEUE_FAMILIES = [
  'critical',
  'ops',
  'notify',
  'print',
  'import',
  'analytics',
] as const;

export type ThunderQueueFamily = (typeof THUNDER_QUEUE_FAMILIES)[number];

export const THUNDER_ERROR_CODES = {
  REDIS_UNAVAILABLE: 'THUNDER.REDIS_UNAVAILABLE',
  JOB_NOT_FOUND: 'THUNDER.JOB_NOT_FOUND',
  IDEMPOTENCY_CONFLICT: 'THUNDER.IDEMPOTENCY_CONFLICT',
  UNKNOWN_JOB_TYPE: 'THUNDER.UNKNOWN_JOB_TYPE',
  PROCESSOR_UNAVAILABLE: 'THUNDER.PROCESSOR_UNAVAILABLE',
  MODULE_DISABLED: 'THUNDER.MODULE_DISABLED',
  SHED_P4: 'THUNDER.SHED_P4',
  FAIRNESS_THROTTLE: 'THUNDER.FAIRNESS_THROTTLE',
  LICENSE_INVALID: 'THUNDER.LICENSE_INVALID',
  SYSTEM_MODE_BLOCKS: 'THUNDER.SYSTEM_MODE_BLOCKS',
  FLAG_DISABLED: 'THUNDER.FLAG_DISABLED',
  IN_FLIGHT_LOCK: 'THUNDER.IN_FLIGHT_LOCK',
  RULE_INVALID_ACTION: 'THUNDER.RULE.INVALID_ACTION',
  RULE_CYCLE_DETECTED: 'THUNDER.RULE.CYCLE_DETECTED',
  RULE_EVAL_TIMEOUT: 'THUNDER.RULE.EVAL_TIMEOUT',
  RULE_INVALID_LOGIC: 'THUNDER.RULE.INVALID_LOGIC',
  RULE_NOT_FOUND: 'THUNDER.RULE.NOT_FOUND',
  PAYLOAD_TOO_LARGE: 'THUNDER.PAYLOAD_TOO_LARGE',
  LAYOUT_INVALID: 'THUNDER.LAYOUT_INVALID',
  SIGNAL_NOT_FOUND: 'THUNDER.SIGNAL_NOT_FOUND',
  RECO_NOT_FOUND: 'THUNDER.RECO_NOT_FOUND',
  RECO_INVALID_STATE: 'THUNDER.RECO_INVALID_STATE',
  COMPANY_REQUIRED: 'THUNDER.COMPANY_REQUIRED',
  ENTITLEMENT_DENIED: 'THUNDER.ENTITLEMENT_DENIED',
} as const;

export type ThunderErrorCode =
  (typeof THUNDER_ERROR_CODES)[keyof typeof THUNDER_ERROR_CODES];

export function thunderQueueName(family: ThunderQueueFamily): string {
  const env =
    process.env.AUTHORITY_ENV ?? process.env.NODE_ENV ?? 'development';
  return `authority.${env}.thunder.${family}`;
}

export function thunderWorkersEnabled(): boolean {
  if (process.env.THUNDER_WORKERS_ENABLED === 'false') {
    return false;
  }
  if (
    process.env.NODE_ENV === 'test' &&
    process.env.THUNDER_WORKERS_ENABLED !== 'true'
  ) {
    return false;
  }
  return Boolean(process.env.REDIS_URL);
}

export function thunderEventStreamKey(): string {
  const env =
    process.env.AUTHORITY_ENV ?? process.env.NODE_ENV ?? 'development';
  return `authority.${env}.events.main`;
}

export function thunderEventPublisherEnabled(): boolean {
  if (process.env.THUNDER_EVENTS_ENABLED === 'false') {
    return false;
  }
  if (
    process.env.NODE_ENV === 'test' &&
    process.env.THUNDER_EVENTS_ENABLED !== 'true'
  ) {
    return false;
  }
  return Boolean(process.env.REDIS_URL);
}

export function thunderConsumersEnabled(): boolean {
  return thunderEventPublisherEnabled();
}

/**
 * Worker cadence. Ticks were hardcoded at 2s, so four background loops kept
 * the API busy on dev boxes with no way to slow them down.
 */
export function thunderTickMs(envVar: string, fallbackMs: number): number {
  const n = Number(process.env[envVar]);
  if (!Number.isFinite(n) || n <= 0) {
    return fallbackMs;
  }
  return Math.floor(n);
}

/** Module schedulers (backup, inventory) share one cadence owned by Thunder. */
export function thunderScheduleTickMs(): number {
  return thunderTickMs('THUNDER_SCHEDULE_TICK_MS', 60_000);
}

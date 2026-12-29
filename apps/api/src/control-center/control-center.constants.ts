export const CONTROL_CENTER_PATHS = {
  bootstrap: '/control/v1/installations/current/bootstrap',
  keysHistory: '/control/v1/keys/history',
  enroll: '/control/v1/installations/enroll',
  commands: '/control/v1/installations/current/commands',
  telemetry: '/control/v1/installations/telemetry',
} as const;

export const CONTROL_CENTER_CACHE_VERSION = 1;
export const CONTROL_CENTER_STATE_VERSION = 1;
export const CONTROL_CENTER_KEY_STORE_VERSION = 1;
export const CONTROL_CENTER_LEDGER_VERSION = 1;
export const CONTROL_CENTER_DEFAULT_APP_VERSION = '0.1.0';

export const CONTROL_CENTER_STATE_FILE = 'client-state.json';
export const CONTROL_CENTER_CACHE_FILE = 'runtime-cache.json';
export const CONTROL_CENTER_LEDGER_FILE = 'commands-ledger.json';

export const CONTROL_CENTER_PURGE_CODES: ReadonlySet<string> = new Set([
  'CC.INSTALLATION_REVOKED',
  'CC.INSTALLATION_UNKNOWN',
  'CC.INSTANCE_INACTIVE',
  'CC.CUSTOMER_INACTIVE',
]);

export const CONTROL_CENTER_TRUST_ANCHOR_STATUSES: ReadonlySet<string> =
  new Set(['ACTIVE', 'RETIRED']);

export const CONTROL_CENTER_COMMAND_TYPES: ReadonlySet<string> = new Set([
  'HEALTH_CHECK',
  'SYNC_NOW',
  'COLLECT_TELEMETRY',
]);

export const CONTROL_CENTER_SYNC_SCOPES: ReadonlySet<string> = new Set([
  'ALL',
  'LICENSE',
  'ENTITLEMENTS',
]);

export const CONTROL_CENTER_LICENSE_STATES: ReadonlySet<string> = new Set([
  'ACTIVE',
  'GRACE',
  'EXPIRED',
  'REVOKED',
  'NONE',
]);

export const CONTROL_CENTER_ENTITLEMENT_STATES: ReadonlySet<string> = new Set([
  'ACTIVE',
  'SCHEDULED',
  'EXPIRED',
  'REVOKED',
  'NONE',
]);

export const CONTROL_CENTER_SIGNING_ISSUER = 'authority-control-center';

export interface ControlCenterExpectedBinding {
  installationId: string;
  instanceId: string;
  customerId: string;
  edition: string;
  environment: string;
}

export interface ControlCenterTrustedKey {
  keyId: string;
  publicKey: string;
  status: string | null;
}

export interface ControlCenterDocument {
  v: number;
  alg: string;
  keyId: string;
  payload: Record<string, unknown>;
  signature: string;
}

export interface ControlCenterKeyProtection {
  v: number;
  provider: string;
  keyId: string;
  scope?: string;
  blob?: string;
  service?: string;
  account?: string;
}

export interface ControlCenterInstallationState {
  v: number;
  baseUrl: string;
  installationId: string;
  instanceId: string;
  customerId: string;
  edition: string;
  environment: string;
  publicKey: string;
  appVersion: string;
  fingerprint: string;
  keyProtection: ControlCenterKeyProtection;
  enrolledAt: string;
}

export type ControlCenterCommandResultData = Record<
  string,
  string | number | boolean
>;

export interface ControlCenterCommandResultPayload {
  status: 'SUCCEEDED' | 'FAILED';
  summary: string;
  data?: ControlCenterCommandResultData;
}

export interface ControlCenterCommandLedgerEntry {
  idempotencyKey: string;
  executedAt: string;
  result: ControlCenterCommandResultPayload;
  reportedAt: string | null;
  outcome: string;
}

export interface ControlCenterCommandLedger {
  v: number;
  entries: Record<string, ControlCenterCommandLedgerEntry>;
}

export interface ControlCenterBootstrapBody {
  installation?: { id?: string };
  instance?: {
    id?: string;
    customerId?: string;
    edition?: string;
    environment?: string;
  };
  customer?: { id?: string };
  license?: {
    state?: string;
    document?: ControlCenterDocument | null;
  };
  entitlement?: {
    state?: string;
    assignmentId?: string | null;
    document?: ControlCenterDocument | null;
  };
  signing?: { algorithm?: string; keyId?: string; publicKey?: string };
  bundle?: ControlCenterDocument;
}

export interface ControlCenterCache {
  cacheVersion: number;
  acceptedAt: string;
  expected: ControlCenterExpectedBinding;
  trustedKeys: ControlCenterTrustedKey[];
  lastIssuedAt: string;
  response: ControlCenterBootstrapBody;
}

export interface ControlCenterRuntimeConfig {
  baseUrl: string;
  installationId: string;
  cachePath: string;
  expected: ControlCenterExpectedBinding;
}

/** Normalise une origine HTTPS (ou HTTP limité à la boucle locale). */
export function normalizeControlCenterBaseUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.username || url.password || url.search || url.hash) {
      return null;
    }
    const local =
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname === '[::1]' ||
      url.hostname === '::1';
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
      return null;
    }
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

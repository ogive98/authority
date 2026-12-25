export const CONTROL_CENTER_PATHS = {
  bootstrap: '/control/v1/installations/current/bootstrap',
  keysHistory: '/control/v1/keys/history',
  enroll: '/control/v1/installations/enroll',
} as const;

export const CONTROL_CENTER_CACHE_VERSION = 1;

export const CONTROL_CENTER_PURGE_CODES: ReadonlySet<string> = new Set([
  'CC.INSTALLATION_REVOKED',
  'CC.INSTALLATION_UNKNOWN',
  'CC.INSTANCE_INACTIVE',
  'CC.CUSTOMER_INACTIVE',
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

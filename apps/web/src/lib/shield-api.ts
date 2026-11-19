/** Client for AUTHORITY SHIELD APIs (`/api/v1/shield`). */

const SHIELD_API = "/api/v1/shield";

async function shieldFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<{ status: number; data: T | null; message?: string; code?: string }> {
  try {
    const res = await fetch(`${SHIELD_API}${path}`, {
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : undefined),
        ...init?.headers,
      },
      ...init,
    });
    const body = (await res.json().catch(() => null)) as
      | (T & { message?: string; code?: string })
      | null;
    if (!res.ok) {
      return {
        status: res.status,
        data: null,
        message: body?.message ?? `HTTP ${res.status}`,
        code: body?.code,
      };
    }
    return { status: res.status, data: body as T };
  } catch {
    return { status: 503, data: null, message: "API indisponible" };
  }
}

export type ShieldBackupRef = {
  id: string;
  label: string | null;
  scope: string;
  status: string;
  restorable: boolean;
  createdAt: string;
};

export type ShieldScanRow = {
  id: string;
  status: string;
  createdAt: string;
  finishedAt: string | null;
  resultJson: unknown;
  errorJson: unknown;
};

export type ShieldAlert = {
  id: string;
  severity: "info" | "warning" | "critical";
  source: "backup" | "repair" | "shield";
  message: string;
  href: string;
};

export type ShieldFeature = {
  key: "backup" | "audit" | "repair" | "health" | "integrity" | "recovery";
  label: string;
  description: string;
  href: string;
  status: "ok" | "attention";
  metric: string;
};

export type ShieldDashboard = {
  module: {
    key: "shield";
    version: string;
    phase: number;
    phaseLabel: string;
  };
  status: "ok" | "attention";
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
    lastBackup: ShieldBackupRef | null;
    lastVerified: ShieldBackupRef | null;
    openRestoreRequests: number;
    schedule: {
      autoBackup: { enabled: boolean; hourTunis: number; timezone: string };
      retention: { enabled: boolean; hourTunis: number; timezone: string };
    } | null;
  };
  audit: {
    events24h: number;
    events7d: number;
    lastEventAt: string | null;
    journal: "append_only";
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
    journal: "aud_event";
    note: string;
  };
  keys: {
    mfaEncryption: "configured" | "missing";
    licenseSigning: "configured" | "missing";
    documentEncryption: string;
    keyRotation: string;
  };
  integrity: {
    journal: "append_only";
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
    lastStatus: "PASS" | "FAIL" | null;
    lastAt: string | null;
    lastPassAt: string | null;
    stale: boolean;
  };
  alerts: ShieldAlert[];
  features: ShieldFeature[];
  lastScan: ShieldScanRow | null;
};

export type ShieldHealthCheck = {
  id: string;
  label: string;
  status: "ok" | "warning" | "critical";
  message: string;
};

export type ShieldHealthReport = {
  module: { key: "shield"; version: string; phase: number };
  status: "ok" | "degraded" | "critical";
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
    jobs: { pending: number; running: number; failed: number };
  } | null;
  integrity: {
    journal: "append_only";
    hashChain: string;
    documentEncryption: string;
    headSeq: string | null;
    checkpoints: number;
    lastCheckpointAt: string | null;
  };
  lastScan: ShieldScanRow | null;
};

export async function fetchShieldDashboard() {
  return shieldFetch<ShieldDashboard>("/dashboard");
}

export async function fetchShieldHealth() {
  return shieldFetch<ShieldHealthReport>("/health");
}

export async function requestShieldScan(idempotencyKey?: string) {
  return shieldFetch<{ jobId?: string; status: string; replayed: boolean }>(
    "/scans",
    {
      method: "POST",
      body: JSON.stringify(
        idempotencyKey ? { idempotencyKey } : {},
      ),
    },
  );
}

export type ShieldKeyringKey = {
  kind: "KEK" | "SIGNING" | "RECOVERY";
  version: number;
  status: "ACTIVE" | "RETIRED" | "REVOKED";
  algorithm: string;
  hasPublicKey: boolean;
  createdAt: string;
  retiredAt: string | null;
};

export type ShieldKeyringStatus = {
  configured: boolean;
  currentVersion: number;
  unlocked: boolean;
  unlockExpiresAt: string | null;
  signingPublicKey: string | null;
  keys: ShieldKeyringKey[];
};

export type ShieldVaultItem = {
  id: string;
  coreFileId: string;
  documentId: string | null;
  documentTitle: string | null;
  category: string;
  status: string;
  mime: string | null;
  plaintextSize: string;
  ciphertextSize: string;
  plaintextSha256: string;
  ciphertextSha384: string;
  signed: boolean;
  signatureKeyId: string | null;
  createdAt: string;
};

export async function fetchShieldKeyring() {
  return shieldFetch<ShieldKeyringStatus>("/keys/status");
}

export async function bootstrapShieldKeyring(passphrase: string) {
  return shieldFetch<ShieldKeyringStatus>("/keys/bootstrap", {
    method: "POST",
    body: JSON.stringify({ passphrase }),
  });
}

export async function unlockShieldKeyring(passphrase: string) {
  return shieldFetch<ShieldKeyringStatus>("/keys/unlock", {
    method: "POST",
    body: JSON.stringify({ passphrase }),
  });
}

export async function lockShieldKeyring() {
  return shieldFetch<ShieldKeyringStatus>("/keys/lock", { method: "POST" });
}

export async function changeShieldPassphrase(
  currentPassphrase: string,
  nextPassphrase: string,
) {
  return shieldFetch<ShieldKeyringStatus>("/keys/passphrase", {
    method: "POST",
    body: JSON.stringify({ currentPassphrase, nextPassphrase }),
  });
}

export type ShieldKeyringSession = {
  userId: string;
  unlocked: boolean;
  expiresAt: string;
  expiresInSeconds: number;
};

export type ShieldRecoveryKeyIssue = {
  code: string;
  version: number;
  createdAt: string;
};

export async function rotateShieldKeys(passphrase: string) {
  return shieldFetch<ShieldKeyringStatus>("/keys/rotate", {
    method: "POST",
    body: JSON.stringify({ passphrase }),
  });
}

export async function fetchShieldKeyringSessions() {
  return shieldFetch<{ sessions: ShieldKeyringSession[] }>("/keys/sessions");
}

export async function createShieldRecoveryKey() {
  return shieldFetch<ShieldRecoveryKeyIssue>("/keys/recovery", {
    method: "POST",
  });
}

export async function recoverShieldKeyring(
  recoveryCode: string,
  nextPassphrase: string,
) {
  return shieldFetch<ShieldKeyringStatus>("/keys/recover", {
    method: "POST",
    body: JSON.stringify({ recoveryCode, nextPassphrase }),
  });
}

export async function fetchShieldVaultItems() {
  return shieldFetch<ShieldVaultItem[]>("/vault/items?limit=100");
}

export async function encryptShieldVaultItem(input: {
  coreFileId: string;
  documentId?: string;
  category?: string;
}) {
  return shieldFetch<ShieldVaultItem>("/vault/items", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type ShieldVaultVerifyResult = {
  id: string;
  verified: boolean;
  status: string;
  signed: boolean;
  plaintextSha256: string;
  ciphertextSha384: string;
  checkedAt: string;
};

export async function verifyShieldVaultItem(id: string) {
  return shieldFetch<ShieldVaultVerifyResult>(`/vault/items/${id}/verify`, {
    method: "POST",
  });
}

export async function downloadShieldVaultItem(id: string) {
  try {
    const res = await fetch(`${SHIELD_API}/vault/items/${id}/download`, {
      credentials: "include",
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        message?: string;
        code?: string;
      } | null;
      return {
        status: res.status,
        data: null,
        message: body?.message ?? `HTTP ${res.status}`,
        code: body?.code,
      };
    }
    return { status: res.status, data: await res.blob(), message: undefined };
  } catch {
    return { status: 503, data: null, message: "API indisponible" };
  }
}

export type ShieldProtectionMode = "MANUAL" | "AUTO" | "HYBRID";

export type ShieldProtectionPolicy = {
  mode: ShieldProtectionMode;
  updatedAt: string | null;
  updatedByUserId: string | null;
};

export type ShieldPendingProtectionDocument = {
  id: string;
  number: string;
  title: string;
  coreFileId: string;
  linkType: string;
  visibility: string;
  createdAt: string;
};

export type ShieldPendingProtection = {
  mode: ShieldProtectionMode;
  items: ShieldPendingProtectionDocument[];
};

export type ShieldProtectionSummary = {
  mode: ShieldProtectionMode;
  protected: number;
  skipped: number;
  deferred: number;
  failed: number;
  remaining: number;
};

export async function fetchShieldProtectionPolicy() {
  return shieldFetch<ShieldProtectionPolicy>("/protection/policy");
}

export async function setShieldProtectionPolicy(mode: ShieldProtectionMode) {
  return shieldFetch<ShieldProtectionPolicy>("/protection/policy", {
    method: "PUT",
    body: JSON.stringify({ mode }),
  });
}

export async function fetchShieldProtectionPending() {
  return shieldFetch<ShieldPendingProtection>("/protection/pending");
}

export async function processShieldPendingProtection() {
  return shieldFetch<ShieldProtectionSummary>("/protection/pending/process", {
    method: "POST",
  });
}

export type ShieldContainerFile = {
  status: number;
  blob: Blob | null;
  filename: string | null;
  message?: string;
  code?: string;
};

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const match = /filename="([^"]+)"/.exec(header);
  return match?.[1] ?? null;
}

/** Déchiffre un conteneur `.authvault` fourni par l'utilisateur (double-clic Windows). */
export async function openShieldVaultContainer(
  data: Blob | ArrayBuffer,
  filename: string,
): Promise<ShieldContainerFile> {
  const form = new FormData();
  form.append(
    "file",
    data instanceof Blob ? data : new Blob([data]),
    filename,
  );
  const res = await fetch(`${SHIELD_API}/vault/containers/open`, {
    method: "POST",
    credentials: "include",
    body: form,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      message?: string;
      code?: string;
    } | null;
    return {
      status: res.status,
      blob: null,
      filename: null,
      message: body?.message ?? `HTTP ${res.status}`,
      code: body?.code,
    };
  }
  return {
    status: res.status,
    blob: await res.blob(),
    filename: filenameFromDisposition(res.headers.get("Content-Disposition")),
  };
}

/** Télécharge le conteneur `.authvault` chiffré d'un élément du coffre. */
export async function exportShieldVaultContainer(
  id: string,
): Promise<ShieldContainerFile> {
  const res = await fetch(`${SHIELD_API}/vault/items/${id}/container`, {
    credentials: "include",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      message?: string;
      code?: string;
    } | null;
    return {
      status: res.status,
      blob: null,
      filename: null,
      message: body?.message ?? `HTTP ${res.status}`,
      code: body?.code,
    };
  }
  return {
    status: res.status,
    blob: await res.blob(),
    filename:
      filenameFromDisposition(res.headers.get("Content-Disposition")) ??
      `shield-${id}.authvault`,
  };
}

export type ShieldAuditChainStatus = {
  enabled: boolean;
  headSeq: string | null;
  headHash: string | null;
  checkpoints: number;
  lastCheckpointAt: string | null;
};

export type ShieldAuditVerifyIssue = {
  seq: string;
  kind:
    | "sequence_gap"
    | "link_mismatch"
    | "hash_mismatch"
    | "checkpoint_mismatch"
    | "checkpoint_signature";
  detail: string;
};

export type ShieldAuditCheckpoint = {
  id: string;
  seq: string;
  hash: string;
  signed: boolean;
  ok: boolean;
  createdAt: string;
};

export type ShieldAuditVerifyReport = {
  ok: boolean;
  companyId: string;
  events: number;
  legacyEvents: number;
  firstSeq: string | null;
  lastSeq: string | null;
  headHash: string | null;
  checkpoints: ShieldAuditCheckpoint[];
  files: {
    total: number;
    verified: number;
    failed: number;
    lastVerifiedAt: string | null;
  };
  issues: ShieldAuditVerifyIssue[];
  verifiedAt: string;
};

export async function fetchShieldAuditVerify() {
  return shieldFetch<ShieldAuditVerifyReport>("/audit/verify");
}

export async function fetchShieldAuditCheckpoints() {
  return shieldFetch<{
    checkpoints: ShieldAuditCheckpoint[];
    status: ShieldAuditChainStatus;
  }>("/audit/checkpoints");
}

export async function createShieldAuditCheckpoint() {
  return shieldFetch<ShieldAuditCheckpoint>("/audit/checkpoints", {
    method: "POST",
  });
}

export type ShieldRecoveryDrillCheck = {
  id: string;
  label: string;
  status: "ok" | "warn" | "fail" | "skipped";
  detail: string;
};

export type ShieldRecoveryDrill = {
  id: string;
  backupId: string | null;
  backupLabel: string | null;
  status: "PASS" | "FAIL";
  checks: ShieldRecoveryDrillCheck[];
  durationMs: number;
  startedAt: string;
  finishedAt: string | null;
};

export type ShieldRecoverySummary = {
  lastDrill: ShieldRecoveryDrill | null;
  total: number;
  passed: number;
  failed: number;
  lastPassAt: string | null;
  stale: boolean;
};

export async function fetchShieldRecoveryDrills() {
  return shieldFetch<{
    drills: ShieldRecoveryDrill[];
    summary: ShieldRecoverySummary;
  }>("/recovery/drills");
}

export async function runShieldRecoveryDrill(backupId?: string) {
  return shieldFetch<ShieldRecoveryDrill>("/recovery/drills", {
    method: "POST",
    body: JSON.stringify(backupId ? { backupId } : {}),
  });
}

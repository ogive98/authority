/** Client helpers for Control Center backups (`/api/super-admin/v1/backups`). */

export type SaBackupCompany = { id: string; code: string; legalName: string };

export type SaBackupItem = {
  id: string;
  company: SaBackupCompany;
  label: string | null;
  type: string;
  scope: string;
  status: string;
  restorable: boolean;
  locked: boolean;
  sizeBytes: number | null;
  checksumPrefix: string | null;
  hasArtifact: boolean;
  destination: { id: string; name: string; healthStatus: string } | null;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  downloadable: boolean;
};

export type SaBackupDestination = {
  id: string;
  company: SaBackupCompany;
  type: string;
  name: string;
  healthStatus: string;
  enabled: boolean;
  updatedAt: string;
};

export type SaRestoreRequest = {
  id: string;
  company: SaBackupCompany;
  status: string;
  applied: boolean;
  requestedAt: string;
  approvedAt: string | null;
  backup: { id: string; label: string | null; scope: string; status: string } | null;
  errorCode: string | null;
};

export type SaBackupsPayload = {
  asOf: string;
  stats: {
    total: number;
    restorable: number;
    locked: number;
    failed30d: number;
    pendingRestores: number;
    totalBytes: number;
  };
  items: SaBackupItem[];
  destinations: SaBackupDestination[];
  restoreRequests: SaRestoreRequest[];
};

type ApiFail = { ok: false; status: number; message: string };

async function parseError(res: Response): Promise<ApiFail> {
  const body = (await res.json().catch(() => ({}))) as {
    code?: string;
    message?: string | string[];
  };
  let message = `HTTP ${res.status}`;
  if (Array.isArray(body.message)) message = body.message.join(", ");
  else if (typeof body.message === "string" && body.message) message = body.message;
  return { ok: false, status: res.status, message };
}

async function call<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: true; data: T } | ApiFail> {
  try {
    const res = await fetch(`/api/super-admin/v1/backups${path}`, {
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
      ...init,
    });
    if (!res.ok) return parseError(res);
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function fetchSaBackups() {
  return call<SaBackupsPayload>("");
}

export function verifySaBackup(id: string, stepUpCode?: string) {
  return call<{
    ok: true;
    item: {
      id: string;
      status: string;
      restorable: boolean;
      checksumPrefix: string | null;
      completedAt: string | null;
    } | null;
  }>(`/${encodeURIComponent(id)}/verify`, {
    method: "POST",
    body: JSON.stringify({ stepUpCode: stepUpCode || undefined }),
  });
}

export function saBackupDownloadUrl(id: string): string {
  return `/api/super-admin/v1/backups/${encodeURIComponent(id)}/download`;
}

export function formatBytes(bytes: number | null): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} o`;
  const units = ["Ko", "Mo", "Go", "To"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} ${units[unit]}`;
}

export function formatSaDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export const BACKUP_STATUSES = [
  "REQUESTED",
  "QUEUED",
  "RUNNING",
  "VERIFYING",
  "VERIFIED",
  "FAILED",
  "CORRUPTED",
  "LOCKED",
] as const;

export const BACKUP_SCOPES = ["CONFIGURATION", "DATABASE", "SPECIFIC_FOLDERS"] as const;

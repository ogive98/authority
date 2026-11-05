/** Client helpers for the audit explorer (`/api/v1/audit`). */

export type AuditEvent = {
  id: string;
  occurredAt: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  actorUserId: string | null;
  actorName: string | null;
  siteId: string | null;
  ip: string | null;
  device: string | null;
  mode: string | null;
  correlationId: string | null;
};

export type AuditFilters = {
  action?: string;
  entityType?: string;
  entityId?: string;
  actorUserId?: string;
  from?: string;
  to?: string;
  take?: number;
  cursor?: string;
};

export type AuditPage = { events: AuditEvent[]; nextCursor: string | null };

type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

async function api<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
      ...init,
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      return {
        ok: false,
        status: res.status,
        message: body.message ?? `HTTP ${res.status}`,
      };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

function toQuery(filters: AuditFilters): string {
  const params = new URLSearchParams();
  for (const key of [
    "action",
    "entityType",
    "entityId",
    "actorUserId",
    "from",
    "to",
    "cursor",
  ] as const) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  if (filters.take) params.set("take", String(filters.take));
  return params.toString();
}

export async function fetchAuditEvents(
  filters: AuditFilters,
): Promise<ApiResult<AuditPage>> {
  const qs = toQuery(filters);
  return api<AuditPage>(qs ? `/api/v1/audit?${qs}` : "/api/v1/audit");
}

export type AuditExport = { filename: string; blob: Blob };

export async function exportAuditCsv(
  filters: AuditFilters,
): Promise<ApiResult<AuditExport>> {
  try {
    const res = await fetch("/api/v1/audit/exports", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "text/csv" },
      body: JSON.stringify({ ...filters, format: "csv" }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      return {
        ok: false,
        status: res.status,
        message: body.message ?? `HTTP ${res.status}`,
      };
    }
    const disposition = res.headers.get("Content-Disposition") ?? "";
    const match = /filename="([^"]+)"/.exec(disposition);
    return {
      ok: true,
      data: {
        filename: match?.[1] ?? "audit.csv",
        blob: await res.blob(),
      },
    };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function downloadAuditCsv(exported: AuditExport): void {
  const url = URL.createObjectURL(exported.blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = exported.filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Client helpers for Control Center audit journal (`/api/super-admin/v1/audit`). */

export type SaAuditEvent = {
  id: string;
  occurredAt: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  actorUserId: string | null;
  actorName: string | null;
  companyId: string | null;
  company: { code: string; legalName: string };
  siteId: string | null;
  ip: string | null;
  device: string | null;
  mode: string | null;
  correlationId: string | null;
};

export type SaAuditPage = {
  events: SaAuditEvent[];
  nextCursor: string | null;
};

export type SaAuditIntegrity = {
  company: { id: string; code: string; legalName: string };
  status: {
    enabled: boolean;
    headSeq: string | null;
    headHash: string | null;
    checkpoints: number;
    lastCheckpointAt: string | null;
  };
  report: {
    ok: boolean;
    events: number;
    legacyEvents: number;
    firstSeq: string | null;
    lastSeq: string | null;
    headHash: string | null;
    checkpoints: Array<{
      id: string;
      seq: string;
      hash: string;
      signed: boolean;
      ok: boolean;
      createdAt: string;
    }>;
    files: { total: number; verified: number; failed: number; lastVerifiedAt: string | null };
    issues: Array<{ seq: string; kind: string; detail: string }>;
    verifiedAt: string;
  };
};

export type SaAuditFilters = {
  companyId?: string;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
  take?: number;
  cursor?: string;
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

export function auditQueryString(filters: SaAuditFilters): string {
  const params = new URLSearchParams();
  if (filters.companyId) params.set("companyId", filters.companyId);
  if (filters.action) params.set("action", filters.action);
  if (filters.entityType) params.set("entityType", filters.entityType);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.take) params.set("take", String(filters.take));
  if (filters.cursor) params.set("cursor", filters.cursor);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export async function fetchSaAudit(
  filters: SaAuditFilters,
): Promise<{ ok: true; data: SaAuditPage } | ApiFail> {
  try {
    const res = await fetch(`/api/super-admin/v1/audit${auditQueryString(filters)}`, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseError(res);
    return { ok: true, data: (await res.json()) as SaAuditPage };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function saAuditExportUrl(filters: SaAuditFilters): string {
  const { cursor: _cursor, take: _take, ...rest } = filters;
  return `/api/super-admin/v1/audit/export.csv${auditQueryString(rest)}`;
}

export async function fetchSaAuditIntegrity(
  companyId: string,
): Promise<{ ok: true; data: SaAuditIntegrity } | ApiFail> {
  try {
    const res = await fetch(
      `/api/super-admin/v1/audit/integrity?companyId=${encodeURIComponent(companyId)}`,
      {
        credentials: "include",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    if (!res.ok) return parseError(res);
    return { ok: true, data: (await res.json()) as SaAuditIntegrity };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function formatSaTimestamp(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", {
    dateStyle: "short",
    timeStyle: "medium",
  });
}
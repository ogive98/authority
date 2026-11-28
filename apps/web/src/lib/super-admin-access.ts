/** Client helpers for Control Center remote access (`/api/super-admin/v1/access`, companies status). */

export type SaSessionRealm =
  | "SUPER_ADMIN"
  | "BUSINESS"
  | "CUSTOMER_PORTAL"
  | "EMPLOYEE_PORTAL";

export type SaSession = {
  id: string;
  realm: SaSessionRealm;
  realmLabel: string;
  isCurrent: boolean;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    status: string;
  };
};

export type SaSessionsStats = {
  total: number;
  SUPER_ADMIN: number;
  BUSINESS: number;
  CUSTOMER_PORTAL: number;
  EMPLOYEE_PORTAL: number;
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
  url: string,
  init?: RequestInit,
): Promise<{ ok: true; data: T } | ApiFail> {
  try {
    const res = await fetch(url, {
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

export function fetchSaSessions(realm?: string) {
  const params = new URLSearchParams();
  if (realm && realm !== "all") params.set("realm", realm);
  const qs = params.toString();
  return call<{ items: SaSession[]; stats: SaSessionsStats }>(
    `/api/super-admin/v1/access/sessions${qs ? `?${qs}` : ""}`,
  );
}

export function revokeSaSession(id: string, stepUpCode?: string) {
  return call<{ ok: true }>(
    `/api/super-admin/v1/access/sessions/${encodeURIComponent(id)}/revoke`,
    { method: "POST", body: JSON.stringify({ stepUpCode }) },
  );
}

export function purgeExpiredSaSessions(realm: SaSessionRealm) {
  return call<{ ok: true; purged: number }>(
    `/api/super-admin/v1/access/sessions/${realm}/purge-expired`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function setSaCompanyStatus(
  companyId: string,
  status: "ACTIVE" | "SUSPENDED",
  stepUpCode?: string,
) {
  return call<{ ok: true; id: string; status: "ACTIVE" | "SUSPENDED" }>(
    `/api/super-admin/v1/companies/${encodeURIComponent(companyId)}/status`,
    { method: "PATCH", body: JSON.stringify({ status, stepUpCode }) },
  );
}

export function formatSaAgent(userAgent: string | null): string {
  if (!userAgent) return "—";
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Navigateur";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Mac OS X/.test(ua)
      ? "macOS"
      : /Android/.test(ua)
        ? "Android"
        : /iPhone|iPad/.test(ua)
          ? "iOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}

export function formatSaDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRemaining(expiresAt: string): string {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "expirée";
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${String(minutes % 60).padStart(2, "0")}`;
}
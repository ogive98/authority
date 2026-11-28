/** Client helpers for Control Center licence key registry (`/api/super-admin/v1/keys`). */

export type SaKeyState = "ISSUED" | "SOLD" | "ACTIVE" | "EXPIRED" | "REVOKED";

export type SaKeyEdition = "demo" | "starter" | "pro" | "enterprise";

export type SaIssuedKey = {
  id: string;
  plan: string;
  editionLabel: string;
  state: SaKeyState;
  key: string;
  payload: unknown;
  signature: string;
  maxSites: number;
  maxUsers: number;
  expiresAt: string;
  createdAt: string;
  soldAt: string | null;
  revokedAt: string | null;
  customerName: string;
  customerEmail: string | null;
  priceCents: number | null;
  currency: string;
  note: string | null;
  issuedBy: { id: string; name: string } | null;
};

export type SaKeysStats = {
  total: number;
  issued: number;
  sold: number;
  active: number;
  expired: number;
  revoked: number;
  revenueCents: number;
  currency: string;
};

export type SaIssueKeyInput = {
  edition: SaKeyEdition;
  durationDays?: number;
  maxSites?: number;
  maxUsers?: number;
  customerName: string;
  customerEmail?: string;
  priceCents?: number;
  currency?: string;
  note?: string;
  stepUpCode?: string;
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
    const res = await fetch(`/api/super-admin/v1/keys${path}`, {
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

export function fetchSaKeys(state?: string) {
  const params = new URLSearchParams();
  if (state && state !== "all") params.set("state", state);
  const qs = params.toString();
  return call<{ items: SaIssuedKey[]; stats: SaKeysStats }>(
    qs ? `?${qs}` : "",
  );
}

export function issueSaKey(input: SaIssueKeyInput) {
  return call<{ item: SaIssuedKey }>("", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function markSaKeySold(id: string, stepUpCode?: string) {
  return call<{ ok: true; soldAt: string | null }>(
    `/${encodeURIComponent(id)}/sold`,
    { method: "POST", body: JSON.stringify({ stepUpCode }) },
  );
}

export function revokeSaKey(id: string, stepUpCode?: string) {
  return call<{ ok: true; revokedAt: string | null }>(
    `/${encodeURIComponent(id)}/revoke`,
    { method: "POST", body: JSON.stringify({ stepUpCode }) },
  );
}

export const SA_KEYS_EXPORT_URL = "/api/super-admin/v1/keys/export.csv";

export function formatMoney(cents: number | null, currency: string): string {
  if (cents == null) return "—";
  const amount = cents / 100;
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency,
      maximumFractionDigits: 3,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export function formatSaDate(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("fr-FR", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}
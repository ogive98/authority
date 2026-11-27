/** Client helpers for Super Admin license management (`/api/super-admin/v1/license`). */

export type SaLicenseEdition = {
  id: string;
  label: string;
  description: string;
  maxSites: number;
  maxUsers: number;
  durationDays: number;
  paid: boolean;
  moduleKeys: string[];
};

export type SaLicenseOverview = {
  configured: boolean;
  status: string | null;
  plan: string | null;
  source: string | null;
  editionLabel: string | null;
  moduleKeys: string[] | "*" | null;
  limits: { maxSites: number; maxUsers: number } | null;
  usage: { sites: number; users: number };
  expiresAt: string | null;
  companyId: string | null;
  catalogue: SaLicenseEdition[];
};

export type SaLicenseHistoryEntry = {
  id: string;
  plan: string;
  source: string;
  maxSites: number;
  maxUsers: number;
  issuedAt: string;
  expiresAt: string;
  activatedAt: string;
};

export type SaLicensePayload = {
  plan: string;
  maxSites: number;
  maxUsers: number;
  issuedAt: string;
  expiresAt: string;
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
    const res = await fetch(`/api/super-admin/v1/license${path}`, {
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

export function fetchSaLicense() {
  return call<SaLicenseOverview>("");
}

export function fetchSaLicenseHistory() {
  return call<{ items: SaLicenseHistoryEntry[] }>("/history");
}

export function startSaDemo(input: { stepUpCode?: string; companyId?: string }) {
  return call<SaLicenseOverview>("/demo", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function activateSaLicense(input: {
  payload: SaLicensePayload;
  signature: string;
  stepUpCode?: string;
}) {
  return call<unknown>("/activate", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

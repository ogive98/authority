/** Client helpers for Control Center platform flags (`/api/super-admin/v1/flags`). */

export type SaFlag = {
  key: string;
  label: string;
  description: string;
  moduleKey: string;
  moduleEnabled: boolean;
  enabled: boolean;
  stored: boolean;
  updatedAt: string | null;
};

export type SaStoredFlag = {
  key: string;
  moduleKey: string;
  moduleEnabled: boolean;
  enabled: boolean;
  stored: true;
  updatedAt: string;
};

export type SaFlagsPayload = {
  company: { id: string; code: string; legalName: string; status: string };
  items: SaFlag[];
  unknown: SaStoredFlag[];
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
    const res = await fetch(`/api/super-admin/v1/flags${path}`, {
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

export function fetchSaFlags(companyId?: string) {
  const qs = companyId ? `?companyId=${encodeURIComponent(companyId)}` : "";
  return call<SaFlagsPayload>(qs);
}

export function setSaFlag(input: {
  companyId: string;
  flagKey: string;
  enabled: boolean;
  stepUpCode?: string;
}) {
  return call<{ ok: true; item: { key: string; enabled: boolean; updatedAt: string } }>(
    "",
    { method: "POST", body: JSON.stringify(input) },
  );
}
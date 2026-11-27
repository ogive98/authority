/** Client helpers for Control Center company modules (`/api/super-admin/v1/companies`). */

export type SaCompany = {
  id: string;
  code: string;
  legalName: string;
  status: "ACTIVE" | "SUSPENDED";
  country: string;
  currency: string;
};

export type SaModuleStatus = "ENABLED" | "DISABLED";
export type SaModuleHealth =
  | "INACTIVE"
  | "READY"
  | "DEGRADED"
  | "BLOCKED"
  | "ERROR";
export type SaModuleLifecycle =
  | "DISCOVERED"
  | "VALIDATING"
  | "REGISTERED"
  | "READY"
  | "DEGRADED"
  | "ERROR";

export type SaCompanyModule = {
  key: string;
  name: string;
  status: SaModuleStatus;
  lifecycle: SaModuleLifecycle;
  health: SaModuleHealth;
  missingRequiredDependencies: string[];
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
    const res = await fetch(`/api/super-admin/v1${path}`, {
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

export function fetchSaCompanies() {
  return call<{ items: SaCompany[] }>("/companies");
}

export function fetchSaCompanyModules(companyId: string) {
  return call<{ modules: SaCompanyModule[] }>(
    `/companies/${encodeURIComponent(companyId)}/modules`,
  );
}

export function enableSaCompanyModule(companyId: string, moduleKey: string) {
  return call<{ status: SaModuleStatus; changed: boolean; health: SaModuleHealth }>(
    `/companies/${encodeURIComponent(companyId)}/modules/${encodeURIComponent(moduleKey)}/enable`,
    { method: "POST" },
  );
}

export function disableSaCompanyModule(
  companyId: string,
  moduleKey: string,
  force = false,
) {
  return call<{ status: SaModuleStatus; changed: boolean; health: SaModuleHealth }>(
    `/companies/${encodeURIComponent(companyId)}/modules/${encodeURIComponent(moduleKey)}/disable`,
    {
      method: "POST",
      body: JSON.stringify({ force }),
    },
  );
}

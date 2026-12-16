/** Business realm auth helpers (ERP shell) — separate from portal and platform administration. */

export const BUSINESS_LOGIN_PATH = "/login";
export const BUSINESS_HOME_PATH = "/";
export const BUSINESS_COOKIE_NAME = "authority_business_session";

export const BUSINESS_API = {
  login: "/api/v1/identity/auth/login",
  logout: "/api/v1/identity/auth/logout",
  me: "/api/v1/identity/me",
  companies: "/api/v1/organization/companies",
  context: "/api/v1/organization/me/context",
} as const;

export type BusinessMe = {
  id: string;
  email: string;
  displayName: string;
  status: string;
  locale: string;
  timezone: string;
  mfaEnabled: boolean;
  /** Provisional password must be replaced before using the ERP. */
  mustChangePassword?: boolean;
  avatarUrl?: string | null;
  gravatarUrl?: string | null;
  createdAt?: string | null;
  lastLoginAt?: string | null;
  lastLoginIp?: string | null;
  /** Company-scoped assignment (active tenancy). */
  roleCode?: string | null;
  roleLabel?: string | null;
  /** From company Préférences Envois (D156). */
  minPasswordLength?: number | null;
};

/** Prefer local/custom URL, then Gravatar, else null (initials). */
export function resolveAvatarSrc(me: {
  avatarUrl?: string | null;
  gravatarUrl?: string | null;
}): string | null {
  const a = me.avatarUrl?.trim();
  if (a) return a;
  const g = me.gravatarUrl?.trim();
  return g || null;
}

export type BusinessCompany = {
  id: string;
  code: string;
  legalName: string;
  status: string;
};

/** D338 — fiche société étendue (émetteur facture FATTURA). */
export type BusinessCompanyDetail = {
  id: string;
  code: string;
  legalName: string;
  status: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  fiscalMatricule: string | null;
  factorySite: string | null;
  logoDocumentId: string | null;
  country: string;
  currency: string;
  timezone: string;
  vatNumber: string | null;
};

export type UpdateCompanyBody = {
  legalName?: string;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  fiscalMatricule?: string | null;
  factorySite?: string | null;
  logoDocumentId?: string | null;
  country?: string;
  currency?: string;
  timezone?: string;
  vatNumber?: string | null;
};

export type BusinessLoginResult = {
  user: BusinessMe;
  session: { id: string; expiresAt: string };
  realm?: "business";
};

/**
 * True when shell session is missing/invalid (redirect to /login).
 * Do NOT treat 503/timeout as logout — Nest watch restarts are transient.
 */
export function shouldHideShell(httpStatus: number): boolean {
  return httpStatus === 401 || httpStatus === 403;
}

/** API unreachable / timed out — keep cookie, show retry (not login). */
export function isAuthApiUnavailable(httpStatus: number): boolean {
  return httpStatus === 503 || httpStatus === 502 || httpStatus === 504;
}

/** Relative in-app path only (open-redirect safe). */
export function safeBusinessNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return BUSINESS_HOME_PATH;
  }
  if (raw.startsWith(BUSINESS_LOGIN_PATH)) return BUSINESS_HOME_PATH;
  return raw;
}

function apiOrigin(): string {
  return process.env.AUTHORITY_API_ORIGIN ?? "http://127.0.0.1:3001";
}

async function cookieHeader(): Promise<string> {
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  return jar
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
}

async function businessServerFetch<T>(
  path: string,
): Promise<{ status: number; data: T | null }> {
  try {
    const res = await fetch(`${apiOrigin()}${path}`, {
      headers: {
        Accept: "application/json",
        cookie: await cookieHeader(),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return { status: res.status, data: null };
    }
    return { status: res.status, data: (await res.json()) as T };
  } catch {
    return { status: 503, data: null };
  }
}

export async function fetchBusinessMe(): Promise<{
  status: number;
  data: BusinessMe | null;
}> {
  return businessServerFetch<BusinessMe>(BUSINESS_API.me);
}

export async function loginBusiness(input: {
  email: string;
  password: string;
}): Promise<
  | { ok: true; data: BusinessLoginResult }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(BUSINESS_API.login, {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(12_000),
    });
    const body = (await res.json().catch(() => ({}))) as BusinessLoginResult & {
      message?: string | string[];
      code?: string;
    };
    if (!res.ok) {
      let message = "Connexion refusée.";
      if (body.code === "IAM.LOCKED") {
        message =
          "Compte verrouillé après trop d’échecs. Réessayez plus tard ou contactez un admin.";
      } else if (Array.isArray(body.message)) message = body.message.join(" ");
      else if (typeof body.message === "string" && body.message.trim()) {
        message = body.message;
      }
      return { ok: false, status: res.status, message };
    }
    return { ok: true, data: body };
  } catch (err) {
    const timedOut =
      err instanceof DOMException && err.name === "TimeoutError";
    return {
      ok: false,
      status: 0,
      message: timedOut
        ? "Délai dépassé — l’API ne répond pas. Vérifiez que le serveur AUTHORITY tourne."
        : "API indisponible. Vérifiez que le serveur AUTHORITY (API) tourne.",
    };
  }
}

export async function logoutBusiness(): Promise<void> {
  try {
    await fetch(BUSINESS_API.logout, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
  } catch {
    /* clear client-side nav anyway */
  }
}

let _meCache: { at: number; data: BusinessMe } | null = null;
const ME_CACHE_MS = 30_000;

export async function fetchBusinessMeClient(): Promise<
  | { ok: true; data: BusinessMe }
  | { ok: false; status: number; message: string }
> {
  if (_meCache && Date.now() - _meCache.at < ME_CACHE_MS) {
    return { ok: true, data: _meCache.data };
  }
  try {
    const res = await fetch(BUSINESS_API.me, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message: res.status === 401 ? "Session expirée." : `HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as BusinessMe;
    _meCache = { at: Date.now(), data };
    return { ok: true, data };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function updateBusinessMe(input: {
  displayName?: string;
  locale?: string;
  timezone?: string;
  avatarUrl?: string;
  currentPassword?: string;
  password?: string;
}): Promise<
  | { ok: true; data: BusinessMe }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(BUSINESS_API.me, {
      method: "PATCH",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => ({}))) as BusinessMe & {
      message?: string | string[];
    };
    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      if (Array.isArray(body.message)) message = body.message.join(", ");
      else if (typeof body.message === "string") message = body.message;
      return { ok: false, status: res.status, message };
    }
    _meCache = { at: Date.now(), data: body };
    return { ok: true, data: body };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function changeBusinessPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  try {
    const res = await fetch(`${BUSINESS_API.me}/password`, {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as {
        message?: string | string[];
      };
      let message = `HTTP ${res.status}`;
      if (Array.isArray(body.message)) message = body.message.join(" ");
      else if (typeof body.message === "string" && body.message.trim()) {
        message = body.message;
      }
      return { ok: false, status: res.status, message };
    }
    _meCache = null;
    return { ok: true };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

/** D157 — multipart profile photo (field « file »). */
export async function uploadBusinessAvatar(
  file: File,
): Promise<
  | { ok: true; data: BusinessMe }
  | { ok: false; status: number; message: string }
> {
  try {
    const body = new FormData();
    body.append("file", file);
    const res = await fetch(`${BUSINESS_API.me}/avatar`, {
      method: "POST",
      credentials: "include",
      body,
    });
    const json = (await res.json().catch(() => ({}))) as BusinessMe & {
      message?: string | string[];
    };
    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      if (Array.isArray(json.message)) message = json.message.join(", ");
      else if (typeof json.message === "string") message = json.message;
      return { ok: false, status: res.status, message };
    }
    return { ok: true, data: json };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function clearBusinessAvatar(): Promise<
  | { ok: true; data: BusinessMe }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(`${BUSINESS_API.me}/avatar`, {
      method: "DELETE",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    const json = (await res.json().catch(() => ({}))) as BusinessMe & {
      message?: string | string[];
    };
    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      if (Array.isArray(json.message)) message = json.message.join(", ");
      else if (typeof json.message === "string") message = json.message;
      return { ok: false, status: res.status, message };
    }
    return { ok: true, data: json };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export type BusinessSession = {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
};

export async function fetchMySessions(): Promise<
  | { ok: true; data: { currentSessionId: string; items: BusinessSession[] } }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(`${BUSINESS_API.me}/sessions`, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message: `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      data: (await res.json()) as {
        currentSessionId: string;
        items: BusinessSession[];
      },
    };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function revokeMySession(
  sessionId: string,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  try {
    const res = await fetch(`/api/v1/identity/sessions/${sessionId}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!res.ok && res.status !== 204) {
      const body = (await res.json().catch(() => ({}))) as {
        message?: string;
      };
      return {
        ok: false,
        status: res.status,
        message: body.message ?? `HTTP ${res.status}`,
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function listCompanySites(
  companyId: string,
): Promise<
  | { ok: true; data: Array<{ id: string; code: string; type: string; status: string }> }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(
      `${BUSINESS_API.companies}/${encodeURIComponent(companyId)}/sites`,
      {
        credentials: "include",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message: `HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as Array<{
      id: string;
      code: string;
      type: string;
      status: string;
    }>;
    return { ok: true, data: Array.isArray(data) ? data : [] };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function fetchBusinessContext(): Promise<
  | { ok: true; data: { companyId: string | null; siteId: string | null } }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch(BUSINESS_API.context, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      return { ok: false, message: `HTTP ${res.status}` };
    }
    return {
      ok: true,
      data: (await res.json()) as {
        companyId: string | null;
        siteId: string | null;
      },
    };
  } catch {
    return { ok: false, message: "Réseau indisponible." };
  }
}

export async function listAssignedCompanies(): Promise<
  | { ok: true; data: BusinessCompany[] }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(BUSINESS_API.companies, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message: `HTTP ${res.status}`,
      };
    }
    return { ok: true, data: (await res.json()) as BusinessCompany[] };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function setBusinessCompanyContext(
  companyId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {  try {
    const res = await fetch(BUSINESS_API.context, {
      method: "PUT",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ companyId }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as {
        message?: string;
      };
      return {
        ok: false,
        message: body.message ?? `HTTP ${res.status}`,
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: "Réseau indisponible." };
  }
}

export async function fetchCompany(
  companyId: string,
): Promise<
  | { ok: true; data: BusinessCompanyDetail }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(
      `${BUSINESS_API.companies}/${encodeURIComponent(companyId)}`,
      { credentials: "include", headers: { Accept: "application/json" }, cache: "no-store" },
    );
    if (!res.ok) {
      return { ok: false, status: res.status, message: `HTTP ${res.status}` };
    }
    return { ok: true, data: (await res.json()) as BusinessCompanyDetail };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function updateCompany(
  companyId: string,
  body: UpdateCompanyBody,
): Promise<
  | { ok: true; data: BusinessCompanyDetail }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(
      `${BUSINESS_API.companies}/${encodeURIComponent(companyId)}`,
      {
        method: "PATCH",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as {
        message?: string;
      };
      return {
        ok: false,
        status: res.status,
        message: errBody.message ?? `HTTP ${res.status}`,
      };
    }
    return { ok: true, data: (await res.json()) as BusinessCompanyDetail };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function initialsFromName(displayName: string, email: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  if (parts[0] && parts[0].length >= 2) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (email.slice(0, 2) || "?").toUpperCase();
}

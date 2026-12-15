/**
 * AUTHORITY X authentication.
 * Primary mode: automatic binding to the ERP workstation session (shared cookie
 * jar in Electron, credentials: "include"). Pairing code (D274) stays as a
 * fallback when no ERP session exists on this machine.
 */

export type DeviceAuth = {
  token: string;
  deviceId: string;
  companyId: string;
  displayName: string;
  expiresAt: string;
};

export type XSession = {
  kind: "session" | "device";
  displayName: string;
  companyId: string | null;
  siteId: string | null;
};

export const API_BASE =
  (import.meta as { env?: { VITE_AUTHORITY_API?: string } }).env
    ?.VITE_AUTHORITY_API ?? "http://127.0.0.1:3001";

const EMBED_STORAGE_KEY = "authority-x-device-auth";

let cached: DeviceAuth | null = null;
let session: XSession | null = null;

function readEmbedAuth(): DeviceAuth | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(EMBED_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeviceAuth> | null;
    if (!parsed || typeof parsed.token !== "string") return null;
    return parsed as DeviceAuth;
  } catch {
    return null;
  }
}

export function getCachedDeviceAuth(): DeviceAuth | null {
  return cached;
}

export function getXSession(): XSession | null {
  return session;
}

export async function loadDeviceAuth(): Promise<DeviceAuth | null> {
  if (window.authorityX?.getDeviceAuth) {
    cached = (await window.authorityX.getDeviceAuth()) ?? null;
    return cached;
  }
  cached = readEmbedAuth();
  return cached;
}

export async function saveDeviceAuth(auth: DeviceAuth): Promise<void> {
  cached = auth;
  if (window.authorityX?.setDeviceAuth) {
    await window.authorityX.setDeviceAuth(auth);
    return;
  }
  try {
    window.localStorage.setItem(EMBED_STORAGE_KEY, JSON.stringify(auth));
  } catch {
    /* storage full or blocked — session-only auth */
  }
}

export async function clearDeviceAuth(): Promise<void> {
  cached = null;
  if (window.authorityX?.clearDeviceAuth) {
    await window.authorityX.clearDeviceAuth();
    return;
  }
  try {
    window.localStorage.removeItem(EMBED_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function deviceAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (session?.kind === "session") {
    // ERP session cookie is authoritative (SessionGuard prefers it anyway);
    // never let a stale device token override the active company.
    if (session.companyId) headers["X-Authority-Company-Id"] = session.companyId;
    return headers;
  }
  if (cached?.token) {
    headers.Authorization = `Bearer ${cached.token}`;
    if (cached.companyId) headers["X-Authority-Company-Id"] = cached.companyId;
  } else if (session?.companyId) {
    headers["X-Authority-Company-Id"] = session.companyId;
  }
  return headers;
}

type MeShape = {
  displayName?: string;
  username?: string | null;
  email?: string;
  user?: { displayName?: string; email?: string };
};

function displayNameOf(data: unknown): string {
  if (!data || typeof data !== "object") return "Session ERP";
  const me = data as MeShape;
  const name =
    me.displayName ??
    me.user?.displayName ??
    me.username ??
    me.user?.email ??
    me.email ??
    "";
  return name.trim() || "Session ERP";
}

async function readTenancy(headers: Record<string, string>): Promise<{
  companyId: string | null;
  siteId: string | null;
}> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/organization/me/context`, {
      credentials: "include",
      headers: { Accept: "application/json", ...headers },
    });
    if (!res.ok) return { companyId: null, siteId: null };
    const data = (await res.json()) as {
      companyId?: string | null;
      siteId?: string | null;
    };
    return {
      companyId: typeof data.companyId === "string" ? data.companyId : null,
      siteId: typeof data.siteId === "string" ? data.siteId : null,
    };
  } catch {
    return { companyId: null, siteId: null };
  }
}

/**
 * Resolves who X acts as: the ERP session cookie first, then a paired device
 * token. Returns null when neither is valid.
 */
export async function resolveXSession(): Promise<XSession | null> {
  await loadDeviceAuth();
  const baseHeaders: Record<string, string> = { Accept: "application/json" };
  const hasDevice = Boolean(cached?.token);
  // Try the ERP session cookie alone first so we know the session is valid.
  try {
    const res = await fetch(`${API_BASE}/api/v1/identity/me`, {
      credentials: "include",
      headers: baseHeaders,
    });
    if (res.ok) {
      const me: unknown = await res.json().catch(() => null);
      const headers = deviceAuthHeaders();
      const tenancy = await readTenancy(headers);
      session = {
        kind: "session",
        displayName: displayNameOf(me),
        companyId: tenancy.companyId,
        siteId: tenancy.siteId,
      };
      return session;
    }
  } catch {
    // API unreachable — fall through to the cached device token below.
  }
  if (hasDevice) {
    try {
      const res = await fetch(`${API_BASE}/api/v1/identity/me`, {
        credentials: "include",
        headers: { Accept: "application/json", ...deviceAuthHeaders() },
      });
      if (res.ok) {
        const me: unknown = await res.json().catch(() => null);
        session = {
          kind: "device",
          displayName:
            displayNameOf(me) !== "Session ERP"
              ? displayNameOf(me)
              : (cached?.displayName ?? "Poste appairé"),
          companyId: cached?.companyId ?? null,
          siteId: null,
        };
        return session;
      }
      await clearDeviceAuth();
    } catch {
      if (cached?.token) {
        session = {
          kind: "device",
          displayName: cached.displayName || "Poste appairé",
          companyId: cached.companyId ?? null,
          siteId: null,
        };
        return session;
      }
    }
  }
  session = null;
  return null;
}

/** Kept for the legacy pack shell: true when a session or device is valid. */
export async function verifyDeviceAuth(): Promise<boolean> {
  return (await resolveXSession()) !== null;
}

export async function claimPairCode(code: string): Promise<DeviceAuth> {
  const res = await fetch(`${API_BASE}/api/v1/identity/devices/claim`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      code: code.trim(),
      name: "AUTHORITY X",
      fingerprint: navigator.userAgent.slice(0, 120),
    }),
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(body.message)) message = body.message.join(" · ");
      else if (body.message) message = body.message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  const json = (await res.json()) as DeviceAuth;
  await saveDeviceAuth(json);
  await resolveXSession();
  return json;
}

export function clearXSessionCache(): void {
  session = null;
}

export interface LicenseBootstrapState {
  configured: boolean;
  required: boolean;
  status: "active" | "grace" | "expired" | "invalid" | null;
  plan: string | null;
  source: string | null;
  editionLabel: string | null;
  expiresAt: string | null;
  daysLeft: number | null;
  limits: { maxSites: number; maxUsers: number } | null;
  usage: { sites: number; users: number };
  demoAvailable: boolean;
  clockAnomaly: boolean;
  enforced: boolean;
  serverTime: string;
}

export type LicenseBootstrapResult =
  | { ok: true; state: LicenseBootstrapState }
  | { ok: false; message: string };

export async function fetchLicenseBootstrapState(): Promise<LicenseBootstrapState | null> {
  try {
    const res = await fetch("/api/v1/license/bootstrap/state", {
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    return (await res.json()) as LicenseBootstrapState;
  } catch {
    return null;
  }
}

export async function startLicenseDemo(): Promise<LicenseBootstrapResult> {
  return postBootstrap("demo");
}

export async function activateLicenseKey(
  key: string,
): Promise<LicenseBootstrapResult> {
  return postBootstrap("activate", { key });
}

async function postBootstrap(
  action: "demo" | "activate",
  payload?: Record<string, unknown>,
): Promise<LicenseBootstrapResult> {
  try {
    const res = await fetch(`/api/v1/license/bootstrap/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload ?? {}),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => null)) as
      | (Partial<LicenseBootstrapState> & { message?: unknown })
      | null;
    if (!res.ok || !data || typeof data.plan === "undefined") {
      return { ok: false, message: readErrorMessage(data) };
    }
    return { ok: true, state: data as LicenseBootstrapState };
  } catch {
    return {
      ok: false,
      message: "Le service de licence est injoignable. Réessayez dans un instant.",
    };
  }
}

function readErrorMessage(data: { message?: unknown } | null): string {
  const message = data?.message;
  if (typeof message === "string" && message.length > 0) return message;
  if (Array.isArray(message) && message.length > 0) {
    return String(message[0]);
  }
  return "Activation impossible. Vérifiez la clé puis réessayez.";
}

export function licenseDaysLeft(state: LicenseBootstrapState): number | null {
  if (state.daysLeft !== null) return state.daysLeft;
  if (!state.expiresAt) return null;
  const ms = Date.parse(state.expiresAt) - Date.now();
  return Number.isNaN(ms) ? null : Math.max(0, Math.ceil(ms / 86_400_000));
}
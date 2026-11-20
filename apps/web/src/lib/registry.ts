export type RegistryFeature = {
  id: string;
  label: string;
  href: string;
  flagKey?: string;
};

export type RegistryModule = {
  key: string;
  name: string;
  features: RegistryFeature[];
};

export type MeRegistry = {
  companyId: string | null;
  modules: RegistryModule[];
  flags: { key: string; enabled: boolean }[];
};

export const UNAUTH_REGISTRY: MeRegistry = {
  companyId: null,
  modules: [
    {
      key: "home",
      name: "Tableau de bord",
      features: [{ id: "dashboard", label: "Vue d’ensemble", href: "/" }],
    },
  ],
  flags: [],
};

/**
 * Trust `/me/registry` activation: ensure Accueil only; never invent modules
 * or pad features when the API already returned a tenancy registry (D294 Track E).
 */
export function ensureShellModules(data: MeRegistry): MeRegistry {
  if (!data.modules?.length) {
    return UNAUTH_REGISTRY;
  }
  // Tenancy registry — do not merge FALLBACK features (catalog ≠ activation).
  if (data.companyId) {
    const keys = new Set(data.modules.map((m) => m.key));
    if (keys.has("home")) return data;
    const home = UNAUTH_REGISTRY.modules.find((m) => m.key === "home");
    return home ? { ...data, modules: [home, ...data.modules] } : data;
  }
  // Sparse / no company — only Accueil, never full FALLBACK rail.
  return UNAUTH_REGISTRY;
}

const REGISTRY_TIMEOUT_MS = 4_000;

/**
 * Never throws — shell chrome must keep Accueil even when Nest is down / hangs.
 * 401/403 / network / non-OK → Accueil only (do not fake enabled modules).
 */
export async function fetchMeRegistry(): Promise<MeRegistry> {
  try {
    const res = await fetch("/api/v1/me/registry", {
      credentials: "include",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
    });
    if (res.status === 401 || res.status === 403) {
      return UNAUTH_REGISTRY;
    }
    if (!res.ok) {
      return UNAUTH_REGISTRY;
    }
    const data = (await res.json()) as MeRegistry;
    return ensureShellModules(data);
  } catch {
    return UNAUTH_REGISTRY;
  }
}

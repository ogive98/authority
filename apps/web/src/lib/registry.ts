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
  /** Parent hub key when this module is grouped in the rail (D334). */
  parentKey?: string;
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

function rootKeyOf(
  byKey: Map<string, RegistryModule>,
  moduleKey: string,
): string {
  let current = byKey.get(moduleKey);
  if (!current) return moduleKey;
  const seen = new Set<string>();
  while (current.parentKey && !seen.has(current.key)) {
    seen.add(current.key);
    const parent = byKey.get(current.parentKey);
    if (!parent) break;
    current = parent;
  }
  return current.key;
}

/** Resolve a module (or stale child selection) to its visible root hub key. */
export function rootModuleKey(
  registry: MeRegistry,
  moduleKey: string | null | undefined,
): string {
  if (!moduleKey) return registry.modules[0]?.key ?? "home";
  const byKey = new Map(registry.modules.map((m) => [m.key, m]));
  return rootKeyOf(byKey, moduleKey);
}

export type ModuleView = {
  module: RegistryModule | undefined;
  moduleKey: string;
  features: RegistryFeature[];
};

/**
 * Resolve the selected module to its root hub and aggregate the features of
 * grouped sub-modules so Mission Control stays a single entry point (D334).
 */
export function resolveModuleView(
  registry: MeRegistry,
  moduleKey?: string | null,
): ModuleView {
  const byKey = new Map(registry.modules.map((m) => [m.key, m]));
  const seed =
    (moduleKey ? byKey.get(moduleKey) : undefined) ?? registry.modules[0];
  if (!seed) {
    return {
      module: undefined,
      moduleKey: moduleKey ?? "home",
      features: [],
    };
  }
  const rootKey = rootKeyOf(byKey, seed.key);
  const rootModule = byKey.get(rootKey) ?? seed;
  const features: RegistryFeature[] = [];
  const seen = new Set<string>();
  for (const mod of registry.modules) {
    if (rootKeyOf(byKey, mod.key) !== rootModule.key) continue;
    for (const feature of mod.features) {
      const dedupe = `${feature.href}::${feature.label}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      features.push(feature);
    }
  }
  return { module: rootModule, moduleKey: rootModule.key, features };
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

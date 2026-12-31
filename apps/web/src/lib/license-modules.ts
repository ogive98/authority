/** `*` = no module restriction (current license allows every module). */
export type LicenseModuleKeys = "*" | readonly string[];

export async function fetchLicenseModuleKeys(): Promise<LicenseModuleKeys> {
  const res = await fetch("/api/v1/license/status", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`license ${res.status}`);
  const data = (await res.json()) as { moduleKeys?: LicenseModuleKeys };
  return data.moduleKeys ?? "*";
}

/** `null` = license unknown (loading or error) — callers pick their fallback. */
export function licenseAllowsModule(
  keys: LicenseModuleKeys | null,
  moduleKey: string,
): boolean | null {
  if (keys === null) return null;
  if (keys === "*") return true;
  return keys.includes(moduleKey);
}

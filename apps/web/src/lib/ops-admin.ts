/** Roles allowed to see and edit GHOST/PATCH ops settings. */
const OPS_SETTINGS_ROLES = new Set(["admin", "super_admin"]);

function normalizeRole(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export function canManageOpsSettings(
  roleCode: string | null | undefined,
  roleLabel?: string | null,
): boolean {
  return (
    OPS_SETTINGS_ROLES.has(normalizeRole(roleCode)) ||
    OPS_SETTINGS_ROLES.has(normalizeRole(roleLabel))
  );
}

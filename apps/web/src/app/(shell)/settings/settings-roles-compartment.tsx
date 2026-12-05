"use client";

import { AButton, AErrorState, ASkeleton, ASwitch } from "@/components/a";
import { groupPermissionsByModule } from "@/lib/permission-groups";
import { softPanel, softSelect } from "@/lib/d294-ui";
import type { RoleGrants } from "@/lib/users";

type Props = {
  roleCaps: { canWriteRole: boolean; roles: string[] } | null;
  roleCapsError: string | null;
  selectedRole: string;
  setSelectedRole: (role: string) => void;
  roleGrants: RoleGrants | null;
  roleGrantKeys: Set<string>;
  roleGrantsLoading: boolean;
  roleGrantsBusy: boolean;
  roleGrantsMsg: string | null;
  roleGrantsError: string | null;
  toggleRoleGrant: (key: string, on: boolean) => void;
  onSaveRoleGrants: () => void;
};

/** Compartiment « rôles » — pack effectif de permissions par rôle société. */
export function SettingsRolesCompartment({
  roleCaps,
  roleCapsError,
  selectedRole,
  setSelectedRole,
  roleGrants,
  roleGrantKeys,
  roleGrantsLoading,
  roleGrantsBusy,
  roleGrantsMsg,
  roleGrantsError,
  toggleRoleGrant,
  onSaveRoleGrants,
}: Props) {
  return (
    <section className={`${softPanel} max-w-3xl`}>
      <h2 className="text-[length:var(--a-text-md)] font-medium text-a-accent">
        Permissions par fonctionnalité
      </h2>
      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
        Pack effectif du rôle pour cette société. Retirer une clé
        présente dans le pack global crée un déni société (le global
        reste la base). Les clés protégées (login / session) ne sont
        jamais retirables.
      </p>
      {roleCapsError ? <AErrorState message={roleCapsError} /> : null}
      {!roleCaps ? (
        <ASkeleton className="h-24 w-full" />
      ) : (
        <div className="space-y-3">
          <label className="block max-w-xs space-y-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Rôle
            </span>
            <select
              className={softSelect}
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
            >
              {roleCaps.roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          {roleGrantsLoading ? (
            <ASkeleton className="h-40 w-full" />
          ) : roleGrantsError ? (
            <AErrorState message={roleGrantsError} />
          ) : roleGrants ? (
            <>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {roleGrants.description} ·{" "}
                <span className="a-mono">
                  {roleGrantKeys.size}/{roleGrants.catalog.length}
                </span>{" "}
                permissions actives
              </p>
              <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
                {groupPermissionsByModule(roleGrants.catalog).map(
                  (group) => {
                    const activeCount = group.keys.filter((k) =>
                      roleGrantKeys.has(k),
                    ).length;
                    return (
                      <details
                        key={group.moduleKey}
                        className="rounded-[var(--a-radius-md)] bg-a-surface-2"
                      >
                        <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-[length:var(--a-text-sm)] font-medium text-a-fg hover:bg-a-surface-3">
                          <span>{group.label}</span>
                          <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                            {activeCount}/{group.keys.length}
                          </span>
                        </summary>
                        <ul className="space-y-1 px-3 pb-2">
                          {group.keys.map((key) => {
                            const protectedKey =
                              roleGrants.protectedKeys.includes(key);
                            const inGlobal =
                              roleGrants.globalAllow.includes(key);
                            const inCompany =
                              roleGrants.companyAllow.includes(key);
                            const checked =
                              roleGrantKeys.has(key) || protectedKey;
                            return (
                              <li
                                key={key}
                                className="flex items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 hover:bg-a-surface-3"
                              >
                                <span className="min-w-0">
                                  <span className="a-mono block text-[12px] text-a-fg">
                                    {key}
                                  </span>
                                  {protectedKey ? (
                                    <span className="text-[10px] text-a-fg-subtle">
                                      protégé
                                    </span>
                                  ) : inGlobal ? (
                                    <span className="text-[10px] text-a-fg-subtle">
                                      pack global
                                      {checked
                                        ? ""
                                        : " — déni société"}
                                    </span>
                                  ) : inCompany ? (
                                    <span className="text-[10px] text-a-fg-subtle">
                                      ajout société
                                    </span>
                                  ) : null}
                                </span>
                                <ASwitch
                                  size="sm"
                                  label={key}
                                  checked={checked}
                                  disabled={
                                    protectedKey || roleGrantsBusy
                                  }
                                  onCheckedChange={(on) =>
                                    toggleRoleGrant(key, on)
                                  }
                                />
                              </li>
                            );
                          })}
                        </ul>
                      </details>
                    );
                  },
                )}
              </div>
              <div className="flex items-center gap-3">
                <AButton
                  onClick={() => void onSaveRoleGrants()}
                  disabled={roleGrantsBusy || roleGrantsLoading}
                >
                  {roleGrantsBusy
                    ? "Enregistrement…"
                    : "Enregistrer le pack"}
                </AButton>
                {roleGrantsMsg ? (
                  <p className="text-[length:var(--a-text-xs)] text-a-success">
                    {roleGrantsMsg}
                  </p>
                ) : null}
                {roleGrantsError ? (
                  <p className="text-[length:var(--a-text-xs)] text-a-danger">
                    {roleGrantsError}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      )}
    </section>
  );
}

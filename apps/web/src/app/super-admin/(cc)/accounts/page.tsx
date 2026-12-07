"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import {
  AButton,
  AErrorState,
  AInput,
  AScreenHeader,
  ASkeleton,
} from "@/components/a";
import {
  createSaManagedUser,
  fetchSaManagedUsers,
  provisionSaDefaults,
  resetSaManagedUserPassword,
  setSaManagedUserRole,
  setSaManagedUserStatus,
  type SaManagedUser,
  type SaManagedUsersResponse,
} from "@/lib/super-admin-accounts";

const ROLE_OPTIONS = [
  { code: "admin", label: "Administrateur" },
  { code: "manager", label: "Manager" },
  { code: "accountant", label: "Comptable" },
  { code: "operator", label: "Opérateur" },
] as const;

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Actif",
  DISABLED: "Banni",
  LOCKED: "Verrouillé",
  INVITED: "Invité",
};

const STATUS_TONE: Record<string, string> = {
  ACTIVE: "text-a-success",
  DISABLED: "text-a-danger",
  LOCKED: "text-a-warning",
  INVITED: "text-a-fg-muted",
};

type OneTimeSecret = { label: string; email: string; password: string };

export default function SuperAdminAccountsPage() {
  const [data, setData] = useState<SaManagedUsersResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stepUpCode, setStepUpCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [secret, setSecret] = useState<OneTimeSecret | null>(null);
  const [secretVisible, setSecretVisible] = useState(false);
  const [roleDraft, setRoleDraft] = useState<Record<string, string>>({});

  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [roleCode, setRoleCode] = useState("manager");

  const reload = useCallback(async () => {
    setLoadError(null);
    const res = await fetchSaManagedUsers();
    if (!res.ok) {
      setLoadError(res.message);
      return;
    }
    setData(res.data);
    setRoleDraft(
      Object.fromEntries(
        res.data.items.map((item) => [item.id, item.roleCode ?? "operator"]),
      ),
    );
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  function begin() {
    setBusy(true);
    setFeedback(null);
    setActionError(null);
    setSecretVisible(false);
  }

  function end() {
    setBusy(false);
  }

  async function onProvision() {
    if (busy) return;
    begin();
    const res = await provisionSaDefaults({
      stepUpCode: stepUpCode.trim() || undefined,
    });
    if (!res.ok) {
      setActionError(res.message);
      end();
      return;
    }
    const created = res.data.items.filter((item) => item.outcome === "created");
    const skipped = res.data.items.filter((item) => item.outcome !== "created");
    if (created.length > 0) {
      setSecret({
        label: "Mots de passe provisoires — affichés une seule fois",
        email: created.map((item) => item.email).join(" · "),
        password: created
          .map((item) => `${item.email} / ${item.provisionalPassword}`)
          .join("\n"),
      });
    }
    setFeedback(
      `${created.length} compte(s) créé(s), ${skipped.length} déjà présent(s).`,
    );
    await reload();
    end();
  }

  async function onCreate() {
    if (busy) return;
    begin();
    const res = await createSaManagedUser({
      email: email.trim(),
      displayName: displayName.trim(),
      roleCode,
      stepUpCode: stepUpCode.trim() || undefined,
    });
    if (!res.ok) {
      setActionError(res.message);
      end();
      return;
    }
    setSecret({
      label: "Mot de passe provisoire — affiché une seule fois",
      email: res.data.user.email,
      password: res.data.provisionalPassword,
    });
    setFeedback(`Compte ${res.data.user.email} créé avec le rôle ${res.data.user.roleCode}.`);
    setEmail("");
    setDisplayName("");
    await reload();
    end();
  }

  async function onReset(user: SaManagedUser) {
    if (busy) return;
    if (!window.confirm(`Réinitialiser le mot de passe de ${user.email} ?`)) return;
    begin();
    const res = await resetSaManagedUserPassword(user.id, {
      stepUpCode: stepUpCode.trim() || undefined,
    });
    if (!res.ok) {
      setActionError(res.message);
      end();
      return;
    }
    setSecret({
      label: "Nouveau mot de passe provisoire — affiché une seule fois",
      email: user.email,
      password: res.data.provisionalPassword,
    });
    setFeedback(`Mot de passe réinitialisé pour ${user.email}.`);
    await reload();
    end();
  }

  async function onStatus(
    user: SaManagedUser,
    status: "ACTIVE" | "DISABLED" | "LOCKED",
  ) {
    if (busy) return;
    const verb =
      status === "ACTIVE"
        ? "réactiver"
        : status === "DISABLED"
          ? "bannir"
          : "verrouiller";
    if (!window.confirm(`${verb[0]!.toUpperCase()}${verb.slice(1)} ${user.email} ?`)) {
      return;
    }
    begin();
    const res = await setSaManagedUserStatus(user.id, {
      status,
      stepUpCode: stepUpCode.trim() || undefined,
    });
    if (!res.ok) setActionError(res.message);
    else setFeedback(`${user.email} → ${STATUS_LABEL[status]}.`);
    await reload();
    end();
  }

  async function onRole(user: SaManagedUser) {
    if (busy) return;
    const nextRole = roleDraft[user.id] ?? user.roleCode ?? "operator";
    if (nextRole === user.roleCode) return;
    begin();
    const res = await setSaManagedUserRole(user.id, {
      roleCode: nextRole,
      companyId: data?.companyId,
      stepUpCode: stepUpCode.trim() || undefined,
    });
    if (!res.ok) setActionError(res.message);
    else setFeedback(`Rôle de ${user.email} → ${nextRole}.`);
    await reload();
    end();
  }

  async function copySecret() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret.password);
    } catch {
      /* clipboard denied — the value stays visible */
    }
  }

  if (!data && !loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Comptes" />
        <div className="p-[var(--a-space-6)]">
          <ASkeleton className="h-56 w-full" />
        </div>
      </>
    );
  }

  if (loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Comptes" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState message={loadError} />
          <AButton className="mt-4" variant="secondary" onClick={() => void reload()}>
            Réessayer
          </AButton>
        </div>
      </>
    );
  }

  const users = data!;

  return (
    <>
      <AScreenHeader
        kicker="Control Center"
        title="Comptes & rôles"
        description="Contrôle absolu : création, bannissement, réinitialisation, réattribution des rôles. Chaque action est auditée et protégée par un step-up TOTP en production."
      />
      <div className="space-y-[var(--a-space-6)] p-[var(--a-space-6)]">
        <section className="a-card space-y-4 p-[var(--a-space-4)]">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[length:var(--a-text-xs)] uppercase tracking-wide text-a-fg-subtle">
                Société
              </p>
              <p className="text-[length:var(--a-text-lg)] font-medium text-a-fg">
                {users.companyName}
              </p>
              <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                {users.companyId}
              </p>
            </div>
            <label className="flex min-w-[240px] flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Code TOTP (step-up)
              </span>
              <AInput
                value={stepUpCode}
                onChange={(e) => setStepUpCode(e.target.value)}
                placeholder="123456"
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Comptes", value: users.counts.total },
              { label: "Actifs", value: users.counts.active },
              { label: "Bannis / verrouillés", value: users.counts.disabled + users.counts.locked },
              { label: "Mot de passe à changer", value: users.counts.mustChangePassword },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 p-3"
              >
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">{kpi.label}</p>
                <p className="a-mono text-[length:var(--a-text-2xl)] text-a-fg">{kpi.value}</p>
              </div>
            ))}
          </div>

          {feedback ? (
            <p className="rounded-[var(--a-radius-sm)] bg-a-surface-3 px-3 py-2 text-[length:var(--a-text-sm)] text-a-success">
              {feedback}
            </p>
          ) : null}
          {actionError ? (
            <p className="rounded-[var(--a-radius-sm)] bg-a-surface-3 px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger">
              {actionError}
            </p>
          ) : null}

          {secret ? (
            <div className="rounded-[var(--a-radius-md)] border border-a-accent bg-a-surface-2 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                    {secret.label}
                  </p>
                  <div className="mt-1 flex items-center gap-2 rounded-[var(--a-radius-sm)] bg-a-surface-1 px-2 py-1.5">
                    <p className="a-mono min-w-0 flex-1 break-all text-[length:var(--a-text-sm)] text-a-fg">
                      {secretVisible ? secret.password : "•".repeat(12)}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSecretVisible((v) => !v)}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted transition-colors hover:bg-a-surface-3 hover:text-a-fg"
                      aria-label={secretVisible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      title={secretVisible ? "Masquer" : "Afficher"}
                    >
                      {secretVisible ? (
                        <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <Eye className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>
                  <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {secret.email} — changement obligatoire à la première connexion.
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <AButton size="sm" variant="secondary" onClick={() => void copySecret()}>
                    Copier
                  </AButton>
                  <AButton size="sm" variant="ghost" onClick={() => setSecret(null)}>
                    Masquer
                  </AButton>
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 border-t border-a-border-subtle pt-4">
            <div className="min-w-0 flex-1">
              <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                Comptes par défaut
              </p>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Crée admin@authority.local et manager@authority.local s’ils n’existent
                pas, avec mots de passe provisoires affichés une seule fois.
              </p>
            </div>
            <AButton disabled={busy} onClick={() => void onProvision()}>
              Provisionner admin + manager
            </AButton>
          </div>
        </section>

        <section className="a-card space-y-3 p-[var(--a-space-4)]">
          <h2 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
            Créer un compte
          </h2>
          <div className="grid gap-3 md:grid-cols-4">
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Email</span>
              <AInput
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="prenom.nom@authority.local"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Nom affiché</span>
              <AInput
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Prénom Nom"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Rôle</span>
              <select
                className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
                value={roleCode}
                onChange={(e) => setRoleCode(e.target.value)}
              >
                {ROLE_OPTIONS.map((role) => (
                  <option key={role.code} value={role.code}>
                    {role.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <AButton
                disabled={busy || !email.trim() || !displayName.trim()}
                onClick={() => void onCreate()}
              >
                Créer
              </AButton>
            </div>
          </div>
        </section>

        <section className="a-card p-[var(--a-space-4)]">
          <h2 className="mb-3 text-[length:var(--a-text-sm)] font-medium text-a-fg">
            Utilisateurs de la société
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[length:var(--a-text-sm)]">
              <thead className="text-[length:var(--a-text-xs)] uppercase text-a-fg-subtle">
                <tr>
                  <th className="py-2 pr-4">Utilisateur</th>
                  <th className="py-2 pr-4">Rôle</th>
                  <th className="py-2 pr-4">Statut</th>
                  <th className="py-2 pr-4">Sécurité</th>
                  <th className="py-2 pr-4">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.items.map((user) => (
                  <tr key={user.id} className="border-t border-a-border-subtle align-top">
                    <td className="py-3 pr-4">
                      <p className="text-a-fg">{user.displayName}</p>
                      <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        {user.email}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2">
                        <select
                          className="h-8 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
                          value={roleDraft[user.id] ?? user.roleCode ?? "operator"}
                          onChange={(e) =>
                            setRoleDraft((prev) => ({
                              ...prev,
                              [user.id]: e.target.value,
                            }))
                          }
                        >
                          {ROLE_OPTIONS.map((role) => (
                            <option key={role.code} value={role.code}>
                              {role.label}
                            </option>
                          ))}
                        </select>
                        <AButton
                          size="sm"
                          variant="secondary"
                          disabled={
                            busy ||
                            (roleDraft[user.id] ?? user.roleCode) === user.roleCode
                          }
                          onClick={() => void onRole(user)}
                        >
                          Appliquer
                        </AButton>
                      </div>
                    </td>
                    <td className={`py-3 pr-4 ${STATUS_TONE[user.status] ?? "text-a-fg"}`}>
                      {STATUS_LABEL[user.status] ?? user.status}
                    </td>
                    <td className="py-3 pr-4 text-[length:var(--a-text-xs)] text-a-fg-muted">
                      {user.mustChangePassword ? "Mot de passe provisoire" : "—"}
                      {user.mfaEnabled ? " · MFA" : ""}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-1">
                        <AButton
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void onReset(user)}
                        >
                          Réinitialiser
                        </AButton>
                        {user.status === "ACTIVE" ? (
                          <>
                            <AButton
                              size="sm"
                              variant="danger"
                              disabled={busy}
                              onClick={() => void onStatus(user, "DISABLED")}
                            >
                              Bannir
                            </AButton>
                            <AButton
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => void onStatus(user, "LOCKED")}
                            >
                              Verrouiller
                            </AButton>
                          </>
                        ) : (
                          <AButton
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => void onStatus(user, "ACTIVE")}
                          >
                            Réactiver
                          </AButton>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

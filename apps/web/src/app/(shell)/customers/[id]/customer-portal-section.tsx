"use client";

import { useState } from "react";
import {
  ABadge,
  AButton,
  ADrawer,
  AInput,
  APageSection,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import {
  PORTAL_ROLE_LABELS,
  createPortalMembership,
  fetchPortalLinkableUsers,
  updatePortalMembership,
  type Customer,
  type PortalLinkableUser,
  type PortalMembership,
  type PortalMembershipRole,
} from "@/lib/customers";
import { softSelect } from "@/lib/d294-ui";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
        {label}
      </span>
      {children}
    </label>
  );
}

export function CustomerPortalSection({
  customer,
  memberships,
  busy,
  setBusy,
  onChanged,
  onActionError,
}: {
  customer: Customer;
  memberships: PortalMembership[];
  busy: boolean;
  setBusy: (v: boolean) => void;
  onChanged: () => Promise<void>;
  onActionError: (message: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [linkable, setLinkable] = useState<PortalLinkableUser[]>([]);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<PortalMembershipRole>("buyer");
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  async function openDrawer() {
    setError(null);
    setUserId("");
    setRole("buyer");
    setQ("");
    setOpen(true);
    const res = await fetchPortalLinkableUsers(customer.id);
    if (res.ok) setLinkable(res.data.items);
    else setError(res.message);
  }

  async function searchLinkable() {
    const res = await fetchPortalLinkableUsers(customer.id, q);
    if (res.ok) setLinkable(res.data.items);
    else setError(res.message);
  }

  async function onLink() {
    if (!userId) {
      setError("Sélectionnez un utilisateur.");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await createPortalMembership(customer.id, { userId, role });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setOpen(false);
    await onChanged();
  }

  async function onToggleMembership(m: PortalMembership) {
    setBusy(true);
    onActionError(null);
    const res = await updatePortalMembership(customer.id, m.id, {
      status: m.status === "ACTIVE" ? "REVOKED" : "ACTIVE",
      version: m.version,
    });
    setBusy(false);
    if (!res.ok) {
      onActionError(res.message);
      return;
    }
    await onChanged();
  }

  async function onChangeMembershipRole(
    m: PortalMembership,
    nextRole: PortalMembershipRole,
  ) {
    if (m.role === nextRole) return;
    setBusy(true);
    onActionError(null);
    const res = await updatePortalMembership(customer.id, m.id, {
      role: nextRole,
      version: m.version,
    });
    setBusy(false);
    if (!res.ok) {
      onActionError(res.message);
      return;
    }
    await onChanged();
  }

  return (
    <>
      <APageSection
        title="Portail"
        description="Utilisateurs Identity liés à ce client (login /portal)."
        action={
          <AButton
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void openDrawer()}
          >
            + Utilisateur portail
          </AButton>
        }
      >
        {memberships.length === 0 ? (
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Aucun utilisateur lié. Liez un compte Identity existant (création
            de compte = module Identité).
          </p>
        ) : (
          <ASoftTable>
            <ASoftThead>
              <ASoftTr>
                <ASoftTh>Utilisateur</ASoftTh>
                <ASoftTh>Rôle</ASoftTh>
                <ASoftTh>Statut</ASoftTh>
                <ASoftTh>Actions</ASoftTh>
              </ASoftTr>
            </ASoftThead>
            <tbody>
              {memberships.map((m) => (
                <ASoftTr key={m.id}>
                  <ASoftTd>
                    <div className="font-medium">{m.displayName}</div>
                    <div className="a-mono text-a-fg-muted">{m.email}</div>
                  </ASoftTd>
                  <ASoftTd>
                    <select
                      className={softSelect}
                      aria-label="Rôle"
                      value={
                        (["buyer", "viewer", "admin"] as const).includes(
                          m.role as PortalMembershipRole,
                        )
                          ? m.role
                          : "buyer"
                      }
                      disabled={busy || m.status !== "ACTIVE"}
                      onChange={(e) =>
                        void onChangeMembershipRole(
                          m,
                          e.target.value as PortalMembershipRole,
                        )
                      }
                    >
                      {(
                        Object.keys(PORTAL_ROLE_LABELS) as PortalMembershipRole[]
                      ).map((r) => (
                        <option key={r} value={r}>
                          {PORTAL_ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </ASoftTd>
                  <ASoftTd>
                    <ABadge
                      tone={m.status === "ACTIVE" ? "success" : "neutral"}
                    >
                      {m.status === "ACTIVE" ? "Actif" : "Révoqué"}
                    </ABadge>
                  </ASoftTd>
                  <ASoftTd>
                    <AButton
                      type="button"
                      size="sm"
                      variant={m.status === "ACTIVE" ? "ghost" : "secondary"}
                      disabled={busy}
                      onClick={() => void onToggleMembership(m)}
                    >
                      {m.status === "ACTIVE" ? "Révoquer" : "Réactiver"}
                    </AButton>
                  </ASoftTd>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
        )}
      </APageSection>

      <ADrawer
        open={open}
        onOpenChange={setOpen}
        title="Lier utilisateur portail"
        description="Compte Identity de la société — pas de création ici."
        footer={
          <div className="flex justify-end gap-2">
            <AButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setOpen(false)}
            >
              Annuler
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy || !userId}
              onClick={() => void onLink()}
            >
              {busy ? "…" : "Lier"}
            </AButton>
          </div>
        }
      >
        <div className="space-y-3 p-4">
          <div className="flex gap-2">
            <AInput
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher e-mail ou nom"
              className="flex-1"
            />
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void searchLinkable()}
            >
              Filtrer
            </AButton>
          </div>
          <Field label="Utilisateur">
            <select
              className={softSelect}
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
            >
              <option value="">— Choisir —</option>
              {linkable.map((u) => (
                <option
                  key={u.id}
                  value={u.id}
                  disabled={u.membershipStatus === "ACTIVE"}
                >
                  {u.displayName} · {u.email}
                  {u.membershipStatus === "ACTIVE"
                    ? " (déjà lié)"
                    : u.membershipStatus === "REVOKED"
                      ? " (révoqué — réactiver)"
                      : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Rôle">
            <select
              className={softSelect}
              value={role}
              onChange={(e) =>
                setRole(e.target.value as PortalMembershipRole)
              }
            >
              {(
                Object.keys(PORTAL_ROLE_LABELS) as PortalMembershipRole[]
              ).map((r) => (
                <option key={r} value={r}>
                  {PORTAL_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </Field>
          {error ? (
            <p className="text-[length:var(--a-text-sm)] text-a-danger">
              {error}
            </p>
          ) : null}
        </div>
      </ADrawer>
    </>
  );
}

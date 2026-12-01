"use client";

import { useState } from "react";
import { AButton, AInput } from "@/components/a";
import {
  changeBusinessPassword,
  logoutBusiness,
} from "@/lib/business-auth";

export function ForcedPasswordChange({
  email,
  displayName,
  minPasswordLength,
}: {
  email: string;
  displayName: string;
  minPasswordLength: number;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (newPassword.length < minPasswordLength) {
      setError(`Le nouveau mot de passe doit faire au moins ${minPasswordLength} caractères.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("La confirmation ne correspond pas.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("Choisissez un mot de passe différent du provisoire.");
      return;
    }
    setBusy(true);
    const res = await changeBusinessPassword({ currentPassword, newPassword });
    if (!res.ok) {
      setError(res.message);
      setBusy(false);
      return;
    }
    window.location.assign("/");
  }

  async function onLogout() {
    await logoutBusiness();
    window.location.assign("/login");
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--a-gradient-canvas)] px-[var(--a-space-4)] py-[var(--a-space-8)] text-a-fg">
      <div className="w-full max-w-md space-y-[var(--a-space-5)]">
        <div className="space-y-1 text-center">
          <p className="a-mono text-[length:var(--a-text-xs)] tracking-[0.3em] text-a-fg-subtle">
            AUTHORITY
          </p>
          <h1 className="text-[length:var(--a-text-xl)] font-medium">
            Nouveau mot de passe requis
          </h1>
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            {displayName} · {email}
          </p>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            Le mot de passe provisoire doit être remplacé avant d’accéder à l’ERP.
            Les autres sessions seront déconnectées.
          </p>
        </div>

        <form onSubmit={onSubmit} className="a-card space-y-[var(--a-space-4)] p-[var(--a-space-5)]">
          <label className="flex flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Mot de passe provisoire
            </span>
            <AInput
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Nouveau mot de passe (min. {minPasswordLength})
            </span>
            <AInput
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Confirmation
            </span>
            <AInput
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </label>

          {error ? (
            <p className="rounded-[var(--a-radius-sm)] bg-a-surface-3 px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <AButton type="button" variant="ghost" onClick={() => void onLogout()}>
              Se déconnecter
            </AButton>
            <AButton type="submit" disabled={busy}>
              Enregistrer et continuer
            </AButton>
          </div>
        </form>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AButton } from "@/components/a";
import { softPanel } from "@/lib/d294-ui";
import {
  activateLicenseKey,
  fetchLicenseBootstrapState,
  licenseDaysLeft,
  type LicenseBootstrapState,
} from "@/lib/license-bootstrap";
import { useLocaleStore } from "@/stores/locale-store";

type ProvisionalState = {
  active: boolean;
  displayName: string | null;
  expiresAt: string | null;
  remainingMs: number | null;
  started: boolean;
  startedAt: string | null;
  durationMs: number | null;
};

function monotonicNow(): number {
  return typeof performance !== "undefined" ? performance.now() : 0;
}

function formatRemaining(ms: number, italian: boolean): string {
  if (ms <= 0) return italian ? "scaduto" : "expiré";
  const totalMinutes = Math.floor(ms / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  const d = italian ? "g" : "j";
  if (days > 0) return `${days} ${d} ${hours} h ${minutes} min`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  return `${minutes} min`;
}

function formatDate(iso: string | null, italian: boolean): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(italian ? "it-IT" : "fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
  });
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-a-border/60 py-1.5 last:border-0">
      <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
        {label}
      </span>
      <span className="text-right text-[length:var(--a-text-sm)] text-a-fg">
        {value}
      </span>
    </div>
  );
}

export function SettingsRegistrationCompartment() {
  const italian = useLocaleStore((s) => s.locale) === "it";
  const [license, setLicense] = useState<LicenseBootstrapState | null>(null);
  const [licenseLoaded, setLicenseLoaded] = useState(false);
  const [provisional, setProvisional] = useState<ProvisionalState | null>(null);
  const [provisionalAnchor, setProvisionalAnchor] = useState<{
    remainingMs: number;
    at: number;
  } | null>(null);
  const [keyDraft, setKeyDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(() => monotonicNow());

  const loadLicense = useCallback(async () => {
    const next = await fetchLicenseBootstrapState();
    setLicense(next);
    setLicenseLoaded(true);
    return next;
  }, []);

  const loadProvisional = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/identity/bootstrap/provisional", {
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        setProvisional(null);
        setProvisionalAnchor(null);
        return;
      }
      const next = (await res.json()) as ProvisionalState;
      setProvisional(next);
      if (
        next.active &&
        next.started &&
        typeof next.remainingMs === "number"
      ) {
        // Display countdown ticks from the monotonic clock between server
        // polls — the PC date/time cannot skew it.
        setProvisionalAnchor({
          remainingMs: next.remainingMs,
          at: monotonicNow(),
        });
      } else {
        setProvisionalAnchor(null);
      }
    } catch {
      setProvisional(null);
      setProvisionalAnchor(null);
    }
  }, []);

  useEffect(() => {
    void loadLicense();
    void loadProvisional();
    const refresh = window.setInterval(() => void loadProvisional(), 30_000);
    const clock = window.setInterval(() => setTick(monotonicNow()), 1_000);
    return () => {
      window.clearInterval(refresh);
      window.clearInterval(clock);
    };
  }, [loadLicense, loadProvisional]);

  async function onActivate() {
    const key = keyDraft.trim();
    if (!key) {
      setError("Collez la clé générée par le Control Center.");
      return;
    }
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await activateLicenseKey(key);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setLicense(res.state);
      setKeyDraft("");
      setFeedback("Licence activée pour cette installation.");
    } finally {
      setBusy(false);
    }
  }

  const daysLeft = license ? licenseDaysLeft(license) : null;
  const provisionalRemaining =
    provisional?.active && provisional.started && provisionalAnchor
      ? Math.max(
          0,
          provisionalAnchor.remainingMs - (tick - provisionalAnchor.at),
        )
      : null;
  const provisionalBudget =
    typeof provisional?.remainingMs === "number"
      ? provisional.remainingMs
      : (provisional?.durationMs ?? null);

  return (
    <div className="max-w-2xl space-y-5">
      <section className={`${softPanel} space-y-2`}>
        <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
          Licence de cette installation
        </h3>
        {!licenseLoaded ? (
          <p className="text-[length:var(--a-text-sm)] text-a-fg-subtle">
            Lecture de la licence…
          </p>
        ) : license ? (
          <div>
            <Row
              label="Édition"
              value={
                license.editionLabel ??
                license.plan ??
                (license.required ? "Aucune" : "Non configurée")
              }
            />
            <Row
              label="Source"
              value={
                license.source === "SIGNED"
                  ? "Clé signée Control Center"
                  : license.source === "DEMO"
                    ? "Démo locale"
                    : "—"
              }
            />
            <Row
              label="Statut"
              value={
                license.status === "active"
                  ? "Active"
                  : license.status === "grace"
                    ? "Grâce"
                    : license.status === "expired"
                      ? "Expirée"
                      : license.status === "invalid"
                        ? "Invalide"
                        : "—"
              }
            />
            <Row label="Expiration" value={formatDate(license.expiresAt, italian)} />
            <Row
              label="Jours restants"
              value={
                daysLeft === null
                  ? "Illimité"
                  : daysLeft > 0
                    ? `J-${daysLeft}`
                    : "Expirée"
              }
            />
            {license.limits ? (
              <Row
                label="Limites"
                value={`${license.limits.maxSites} site(s) · ${license.limits.maxUsers} compte(s)`}
              />
            ) : null}
            <Row
              label="Utilisation"
              value={`${license.usage.sites} site(s) · ${license.usage.users} compte(s)`}
            />
          </div>
        ) : (
          <p className="text-[length:var(--a-text-sm)] text-a-fg-subtle">
            Service de licence injoignable.
          </p>
        )}
      </section>

      {provisional?.active && provisional.started && provisionalRemaining !== null ? (
        <section className={`${softPanel} space-y-2`}>
          <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
            Compte provisoire
          </h3>
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Il reste{" "}
            <span className="font-medium text-a-accent">
              {formatRemaining(provisionalRemaining, italian)}
            </span>{" "}
            avant l&apos;expiration
            {provisional.displayName ? ` du compte ${provisional.displayName}` : ""}.
            Compte à rebours géré par l&apos;horloge interne AUTHORITY,
            indépendant de l&apos;horloge du PC. Créez le premier compte ERP
            pour conserver l&apos;accès.
          </p>
          <Link
            href="/identity/users"
            className="inline-flex items-center rounded-[var(--a-radius-sm)] border border-a-border px-3 py-1.5 text-[length:var(--a-text-sm)] text-a-fg transition-colors hover:border-a-accent hover:text-a-accent"
          >
            Créer le premier compte ERP
          </Link>
        </section>
      ) : provisional?.active && !provisional.started ? (
        <section className={`${softPanel} space-y-2`}>
          <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
            Compte provisoire
          </h3>
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Le compte provisoire est actif. Son compte à rebours
            {provisionalBudget !== null
              ? ` de ${formatRemaining(provisionalBudget, italian)}`
              : ""}{" "}
            démarrera à la première connexion, piloté par l&apos;horloge interne
            AUTHORITY (indépendante de l&apos;horloge du PC). Créez le premier
            compte ERP pour conserver l&apos;accès.
          </p>
          <Link
            href="/identity/users"
            className="inline-flex items-center rounded-[var(--a-radius-sm)] border border-a-border px-3 py-1.5 text-[length:var(--a-text-sm)] text-a-fg transition-colors hover:border-a-accent hover:text-a-accent"
          >
            Créer le premier compte ERP
          </Link>
        </section>
      ) : provisional?.expiresAt || provisional?.started ? (
        <section className={`${softPanel} space-y-2`}>
          <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
            Compte provisoire
          </h3>
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Le compte provisoire a expiré. Créez un compte ERP permanent pour
            continuer.
          </p>
          <Link
            href="/identity/users"
            className="inline-flex items-center rounded-[var(--a-radius-sm)] border border-a-border px-3 py-1.5 text-[length:var(--a-text-sm)] text-a-fg transition-colors hover:border-a-accent hover:text-a-accent"
          >
            Créer le premier compte ERP
          </Link>
        </section>
      ) : null}

      <section className={`${softPanel} space-y-3`}>
        <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
          Clé Control Center
        </h3>
        <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
          Les clés sont générées dans le Control Center (Super Admin › Clés),
          signées pour cette installation. Collez la clé puis activez-la.
        </p>
        <label
          htmlFor="registration-key"
          className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
        >
          Clé de licence
        </label>
        <textarea
          id="registration-key"
          className="a-mono min-h-20 w-full resize-y rounded-[var(--a-radius-sm)] border border-a-border bg-a-surface-1 px-2.5 py-2 text-[length:var(--a-text-xs)] text-a-fg outline-none focus:border-a-accent"
          value={keyDraft}
          onChange={(ev) => setKeyDraft(ev.target.value)}
          placeholder="AUTH1.…"
          spellCheck={false}
          autoComplete="off"
        />
        {feedback ? (
          <p className="border-l border-a-success px-3 py-1 text-[10px] text-a-success-fg">
            {feedback}
          </p>
        ) : null}
        {error ? (
          <p
            className="border-l border-a-danger px-3 py-1 text-[10px] text-a-danger-fg"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        <AButton type="button" onClick={() => void onActivate()} disabled={busy}>
          {busy ? "Activation…" : "Activer la clé"}
        </AButton>
      </section>
    </div>
  );
}

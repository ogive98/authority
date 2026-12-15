"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AButton } from "@/components/a/a-button";
import { DotField } from "@/components/brand/dot-field";
import {
  activateLicenseKey,
  fetchLicenseBootstrapState,
  licenseDaysLeft,
  startLicenseDemo,
  type LicenseBootstrapState,
} from "@/lib/license-bootstrap";

type Mode = "idle" | "key";

export default function SetupLicenseClient() {
  const router = useRouter();
  const [state, setState] = useState<LicenseBootstrapState | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<Mode>("idle");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<"demo" | "key" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    setLoading(true);
    const next = await fetchLicenseBootstrapState();
    setState(next);
    setLoading(false);
  }

  async function startDemo() {
    setBusy("demo");
    setError(null);
    try {
      const res = await startLicenseDemo();
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setState(res.state);
      setSuccess(
        "Version démo activée : 30 jours, 1 site, 5 utilisateurs. Le compteur est visible en haut de l'application.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function submitKey() {
    const trimmed = key.trim();
    if (trimmed.length === 0) {
      setError("Collez la clé fournie par votre revendeur AUTHORITY.");
      return;
    }
    setBusy("key");
    setError(null);
    try {
      const res = await activateLicenseKey(trimmed);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setState(res.state);
      setSuccess("Licence activée. Bon travail.");
    } finally {
      setBusy(null);
    }
  }

  const configured = Boolean(state?.configured);
  const daysLeft = state ? licenseDaysLeft(state) : null;

  return (
    <div
      data-theme="dark"
      className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-a-surface-1 px-5 py-10 text-a-fg"
    >
      <DotField constellations comet />

      <main className="relative z-10 flex w-full max-w-[430px] flex-col items-center">
        <div className="mb-8 flex flex-col items-center gap-2">
          <Image
            src="/brand/authority-wordmark.svg"
            alt="AUTHORITY"
            width={695}
            height={82}
            className="h-[22px] w-auto"
            unoptimized
            priority
          />
          <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-a-fg-subtle">
            Activation de la licence
          </p>
        </div>

        {loading ? (
          <p className="py-16 text-[11px] text-a-fg-subtle">Chargement…</p>
        ) : !state ? (
          <section className="w-full rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2/60 p-5 text-center">
            <p className="text-[11px] leading-relaxed text-a-fg-muted">
              Le service de licence ne répond pas. Vérifiez que l&apos;application est
              bien démarrée puis réessayez.
            </p>
            <AButton className="mt-4 w-full" onClick={() => void refresh()}>
              Réessayer
            </AButton>
          </section>
        ) : success ? (
          <section className="w-full rounded-[var(--a-radius-md)] border border-a-success/40 bg-a-surface-2/60 p-5 text-center">
            <p className="text-[11px] leading-relaxed text-a-success-fg">{success}</p>
            <AButton
              className="mt-4 w-full"
              onClick={() => router.replace("/")}
            >
              Ouvrir l&apos;application
            </AButton>
          </section>
        ) : (
          <div className="w-full space-y-4">
            {configured ? (
              <section className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2/60 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-a-fg-subtle">
                    Licence en place
                  </p>
                  <span className="rounded-full border border-a-border px-2 py-0.5 text-[9px] uppercase tracking-[0.12em] text-a-fg-muted">
                    {state.source === "DEMO" ? "Démo" : "Signée"}
                  </span>
                </div>
                <p className="mt-2 text-sm font-medium text-a-fg">
                  {state.editionLabel ?? state.plan}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-a-fg-muted">
                  {daysLeft === null
                    ? "Sans date d'expiration connue."
                    : daysLeft <= 0
                      ? "Licence expirée : les écritures sont bloquées, la consultation et les exports restent possibles."
                      : `Expire dans ${daysLeft} jour${daysLeft > 1 ? "s" : ""}.`}
                </p>
                {state.clockAnomaly ? (
                  <p className="mt-2 border-l border-a-danger px-3 py-1 text-[10px] text-a-danger-fg" role="alert">
                    Horloge système antérieure à la dernière utilisation : les
                    écritures sont bloquées jusqu&apos;à activation d&apos;une clé valide.
                  </p>
                ) : null}
                <AButton
                  variant="secondary"
                  className="mt-3 w-full"
                  onClick={() => router.replace("/")}
                >
                  Continuer vers l&apos;ERP
                </AButton>
              </section>
            ) : (
              <section className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2/60 p-4 text-center">
                <p className="text-sm font-medium text-a-fg">
                  Première mise en route
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-a-fg-muted">
                  Activez AUTHORITY avec la démo de 30 jours ou la clé fournie
                  par votre revendeur.
                </p>
              </section>
            )}

            {configured ? null : (
              <>
                <button
                  type="button"
                  className="flex w-full items-start gap-3 rounded-[var(--a-radius-md)] border border-a-accent/40 bg-a-accent/10 p-4 text-left transition-colors hover:border-a-accent"
                  onClick={() => void startDemo()}
                  disabled={busy !== null || !state.demoAvailable}
                >
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-a-accent/50 text-[11px] font-semibold text-a-accent">
                    30
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-a-fg">
                      {busy === "demo" ? "Activation de la démo…" : "Version démo — 30 jours"}
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-relaxed text-a-fg-muted">
                      {state.demoAvailable
                        ? "Compteur intégré et alertes de fin de période. 1 site, 5 utilisateurs."
                        : "La démo a déjà été utilisée sur cette installation."}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  className="flex w-full items-start gap-3 rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2/60 p-4 text-left transition-colors hover:border-a-fg-muted"
                  onClick={() => setMode(mode === "key" ? "idle" : "key")}
                  aria-expanded={mode === "key"}
                >
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-a-border text-[11px] text-a-fg-muted">
                    ⌘
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-a-fg">
                      Saisir ma clé de licence
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-relaxed text-a-fg-muted">
                      Clé fournie par votre revendeur AUTHORITY (AUTH1…).
                    </span>
                  </span>
                </button>
              </>
            )}

            {mode === "key" || configured ? (
              <section className="space-y-3 rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2/60 p-4">
                <label
                  htmlFor="license-key"
                  className="block text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
                >
                  Clé de licence
                </label>
                <textarea
                  id="license-key"
                  className="min-h-[72px] w-full resize-none rounded-[var(--a-radius-sm)] border border-a-border bg-a-surface-1 px-3 py-2 font-mono text-[11px] leading-relaxed text-a-fg outline-none focus:border-a-accent"
                  placeholder="AUTH1.…"
                  value={key}
                  onChange={(event) => setKey(event.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                />
                {error ? (
                  <p className="border-l border-a-danger px-3 py-1 text-[10px] leading-relaxed text-a-danger-fg" role="alert">
                    {error}
                  </p>
                ) : null}
                <AButton
                  className="w-full"
                  onClick={() => void submitKey()}
                  disabled={busy !== null}
                >
                  {busy === "key" ? "Activation…" : "Activer la clé"}
                </AButton>
              </section>
            ) : null}

            {error && mode !== "key" && !configured ? (
              <p className="border-l border-a-danger px-3 py-1 text-[10px] leading-relaxed text-a-danger-fg" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        )}

        <p className="mt-8 text-center text-[9px] leading-relaxed text-a-fg-subtle">
          La clé est vérifiée localement par le moteur AUTHORITY ; aucune donnée
          métier n&apos;est transmise.
        </p>
      </main>
    </div>
  );
}
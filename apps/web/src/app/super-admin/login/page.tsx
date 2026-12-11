"use client";

import { Suspense, useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AButton } from "@/components/a/a-button";
import { AInput } from "@/components/a/a-input";
import { ASkipLink } from "@/components/a/a-skip-link";
import { CompanyBrandPlate } from "@/components/shell/company-brand-plate";
import { SA_REPAIR_PATH, safeSuperAdminNext } from "@/lib/super-admin-portal";

type Step = "password" | "mfa" | "recovery" | "recovery-done";

function SuperAdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = useMemo(
    () => safeSuperAdminNext(searchParams.get("next") ?? SA_REPAIR_PATH),
    [searchParams],
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(["", "", ""]);
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[]>([]);
  const [step, setStep] = useState<Step>("password");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function goIn() {
    router.replace(nextPath);
    router.refresh();
  }

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/super-admin/v1/auth/login", {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        code?: string;
        message?: string;
        mfaToken?: string;
        realm?: string;
      };
      if (res.ok && body.realm === "super_admin") {
        goIn();
        return;
      }
      if (
        res.status === 401 &&
        body.code === "IAM.MFA_REQUIRED" &&
        body.mfaToken
      ) {
        setMfaToken(body.mfaToken);
        setStep("mfa");
        return;
      }
      setError(body.message ?? "Connexion refusée.");
    } catch {
      setError("API indisponible.");
    } finally {
      setBusy(false);
    }
  }

  async function submitMfa(e: FormEvent) {
    e.preventDefault();
    if (!mfaToken) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/super-admin/v1/auth/mfa/verify", {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mfaToken, code }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        message?: string;
        realm?: string;
      };
      if (res.ok && body.realm === "super_admin") {
        goIn();
        return;
      }
      setError(body.message ?? "Code MFA refusé.");
    } catch {
      setError("API indisponible.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRecovery(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/super-admin/v1/auth/recovery", {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ codes: recovery.map((c) => c.trim()) }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        message?: string;
        realm?: string;
        recoveryCodes?: string[];
      };
      if (res.ok && body.realm === "super_admin") {
        setNewRecoveryCodes(body.recoveryCodes ?? []);
        setRecovery(["", "", ""]);
        setStep("recovery-done");
        return;
      }
      setError(body.message ?? "Clés de secours refusées.");
    } catch {
      setError("API indisponible.");
    } finally {
      setBusy(false);
    }
  }

  const formSubmit =
    step === "mfa"
      ? submitMfa
      : step === "recovery"
        ? submitRecovery
        : submitPassword;

  return (
    <>
      {step === "recovery-done" ? (
        <div className="w-full space-y-4 rounded-[var(--a-radius-md)] bg-a-surface-2 p-[var(--a-space-5)]">
          <p className="text-[length:var(--a-text-sm)] text-a-fg">
            Clés de secours acceptées. Voici la nouvelle série : elle ne sera
            plus jamais affichée, notez-la hors ligne dès maintenant.
          </p>
          <div className="grid gap-1.5">
            {newRecoveryCodes.map((recoveryCode, index) => (
              <code
                key={recoveryCode}
                className="a-mono rounded-[8px] border border-a-border px-2 py-1.5 text-center text-[13px] tracking-[0.12em]"
              >
                {index + 1}. {recoveryCode}
              </code>
            ))}
          </div>
          <AButton type="button" className="w-full" onClick={goIn}>
            Entrer
          </AButton>
        </div>
      ) : (
        <form
          onSubmit={formSubmit}
          className="w-full space-y-4 rounded-[var(--a-radius-md)] bg-a-surface-2 p-[var(--a-space-5)]"
        >
          {step === "password" ? (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="sa-email"
                  className="text-[length:var(--a-text-sm)]"
                >
                  Identifiant ou e-mail
                </label>
                <AInput
                  id="sa-email"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={email}
                  onChange={(ev) => setEmail(ev.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="sa-password"
                  className="text-[length:var(--a-text-sm)]"
                >
                  Mot de passe
                </label>
                <AInput
                  id="sa-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(ev) => setPassword(ev.target.value)}
                  required
                />
              </div>
            </>
          ) : step === "mfa" ? (
            <div className="space-y-1.5">
              <label htmlFor="sa-mfa" className="text-[length:var(--a-text-sm)]">
                Code TOTP
              </label>
              <AInput
                id="sa-mfa"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(ev) => setCode(ev.target.value)}
                required
                minLength={6}
                maxLength={8}
              />
            </div>
          ) : (
            <>
              <p className="text-[length:var(--a-text-xs)] leading-relaxed text-a-fg-muted">
                Saisissez les trois clés de secours générées lors de
                l&apos;installation. Aucun identifiant ni mot de passe n&apos;est
                demandé.
              </p>
              {recovery.map((value, index) => (
                <div key={index} className="space-y-1.5">
                  <label
                    htmlFor={`sa-recovery-${index}`}
                    className="text-[length:var(--a-text-sm)]"
                  >
                    Clé de secours {index + 1}
                  </label>
                  <AInput
                    id={`sa-recovery-${index}`}
                    type="text"
                    autoComplete="off"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    className="a-mono uppercase tracking-[0.12em]"
                    value={value}
                    onChange={(ev) =>
                      setRecovery((current) =>
                        current.map((item, position) =>
                          position === index ? ev.target.value : item,
                        ),
                      )
                    }
                    required
                    maxLength={11}
                  />
                </div>
              ))}
            </>
          )}
          {error ? (
            <p
              className="rounded-[10px] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <AButton type="submit" className="w-full" disabled={busy}>
            {busy
              ? "…"
              : step === "mfa"
                ? "Vérifier MFA"
                : step === "recovery"
                  ? "Ouvrir avec les clés"
                  : "Entrer"}
          </AButton>
        </form>
      )}
      <p className="text-center text-[length:var(--a-text-xs)] text-a-fg-subtle">
        Accès réservé · identifiants hors application (MFA obligatoire).
        <br />
        Après connexion →{" "}
        <span className="a-mono text-a-accent">{SA_REPAIR_PATH}</span>
        {step === "password" || step === "recovery" ? (
          <>
            <br />
            <button
              type="button"
              className="mt-1 text-a-accent hover:underline"
              onClick={() => {
                setError(null);
                setStep(step === "recovery" ? "password" : "recovery");
              }}
            >
              {step === "recovery"
                ? "Revenir au mot de passe"
                : "Utiliser les clés de secours"}
            </button>
          </>
        ) : null}
      </p>
    </>
  );
}

export default function SuperAdminLoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-a-surface-1 px-[var(--a-space-6)] text-a-fg">
      <ASkipLink href="#login" />
      <main
        id="login"
        className="flex w-full max-w-sm flex-col items-center space-y-[var(--a-space-5)]"
      >
        <CompanyBrandPlate variant="hero" href="/super-admin/login" />
        <p className="a-mono text-center text-[11px] tracking-[0.2em] text-a-spectre">
          CONTROL CENTER
        </p>
        <p className="text-center text-[length:var(--a-text-sm)] text-a-fg-muted">
          Super Admin · cookie distinct · pas le login métier
        </p>
        <Suspense
          fallback={
            <div className="w-full rounded-[var(--a-radius-md)] bg-a-surface-2 p-[var(--a-space-5)] text-center text-a-fg-muted">
              Chargement…
            </div>
          }
        >
          <SuperAdminLoginForm />
        </Suspense>
      </main>
    </div>
  );
}

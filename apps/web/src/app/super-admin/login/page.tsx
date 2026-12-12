"use client";

import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fingerprint, KeyRound, Loader2 } from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { AInput } from "@/components/a/a-input";
import { ASkipLink } from "@/components/a/a-skip-link";
import { CompanyBrandPlate } from "@/components/shell/company-brand-plate";
import { SA_REPAIR_PATH, safeSuperAdminNext } from "@/lib/super-admin-portal";

type Step = "password" | "mfa" | "recovery" | "recovery-done";
type PasskeyPhase = "idle" | "busy" | "error";

function messageOf(body: { message?: string | string[] }): string | null {
  if (Array.isArray(body.message)) return body.message.join(" ");
  if (typeof body.message === "string" && body.message.trim()) {
    return body.message;
  }
  return null;
}

function isLocalHost(host: string): boolean {
  return (
    host === "" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]"
  );
}

function SuperAdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = useMemo(
    () => safeSuperAdminNext(searchParams.get("next") ?? SA_REPAIR_PATH),
    [searchParams],
  );

  const [mounted, setMounted] = useState(false);
  const [host, setHost] = useState("");
  const [passkeysEnrolled, setPasskeysEnrolled] = useState(false);
  const [passkeyPhase, setPasskeyPhase] = useState<PasskeyPhase>("idle");
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(["", "", ""]);
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[]>([]);
  const [step, setStep] = useState<Step>("password");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const online = mounted && !isLocalHost(host);

  useEffect(() => {
    setMounted(true);
    setHost(window.location.hostname);
    fetch("/api/super-admin/v1/passkeys/status", {
      cache: "no-store",
      credentials: "include",
    })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json().catch(() => ({}))) as {
          enrolled?: boolean;
        };
        setPasskeysEnrolled(body.enrolled === true);
      })
      .catch(() => undefined);
  }, []);

  function goIn() {
    router.replace(nextPath);
    router.refresh();
  }

  function backToPassword() {
    setStep("password");
    setMfaToken(null);
    setCode("");
    setRecovery(["", "", ""]);
    setError(null);
  }

  async function loginWithPasskey() {
    setPasskeyPhase("busy");
    setPasskeyError(null);
    try {
      const optionsRes = await fetch(
        "/api/super-admin/v1/passkeys/login/options",
        {
          method: "POST",
          credentials: "include",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({}),
        },
      );
      const optionsBody = (await optionsRes.json().catch(() => ({}))) as {
        message?: string | string[];
        challengeId?: string;
        options?: unknown;
      };
      if (!optionsRes.ok || !optionsBody.options || !optionsBody.challengeId) {
        setPasskeyError(
          messageOf(optionsBody) ??
            "Clé d’accès indisponible. Utilisez le mot de passe ou la console locale.",
        );
        setPasskeyPhase("error");
        return;
      }

      const { startAuthentication } = await import(
        "@simplewebauthn/browser"
      );
      let assertion: unknown;
      try {
        assertion = await startAuthentication(
          optionsBody.options as Parameters<typeof startAuthentication>[0],
        );
      } catch {
        setPasskeyError(
          "Opération annulée sur cet appareil. Rien n’a été modifié : vous pouvez réessayer.",
        );
        setPasskeyPhase("error");
        return;
      }

      const verifyRes = await fetch(
        "/api/super-admin/v1/passkeys/login/verify",
        {
          method: "POST",
          credentials: "include",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            challengeId: optionsBody.challengeId,
            response: assertion,
          }),
        },
      );
      const verifyBody = (await verifyRes.json().catch(() => ({}))) as {
        message?: string | string[];
        realm?: string;
      };
      if (verifyRes.ok && verifyBody.realm === "super_admin") {
        goIn();
        return;
      }
      setPasskeyError(
        messageOf(verifyBody) ??
          "Clé d’accès refusée. Vous pouvez réessayer ou revenir au mot de passe.",
      );
      setPasskeyPhase("error");
    } catch {
      setPasskeyError(
        "API indisponible. Vérifiez que le serveur AUTHORITY tourne, puis réessayez.",
      );
      setPasskeyPhase("error");
    } finally {
      setPasskeyPhase((current) => (current === "busy" ? "idle" : current));
    }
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
        message?: string | string[];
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
      setError(messageOf(body) ?? "Connexion refusée.");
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
        message?: string | string[];
        realm?: string;
      };
      if (res.ok && body.realm === "super_admin") {
        goIn();
        return;
      }
      setError(messageOf(body) ?? "Code MFA refusé.");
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
        message?: string | string[];
        realm?: string;
        recoveryCodes?: string[];
      };
      if (res.ok && body.realm === "super_admin") {
        setNewRecoveryCodes(body.recoveryCodes ?? []);
        setRecovery(["", "", ""]);
        setStep("recovery-done");
        return;
      }
      setError(messageOf(body) ?? "Clés de secours refusées.");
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

  if (!mounted) {
    return (
      <div className="w-full rounded-[var(--a-radius-md)] bg-a-surface-2 p-[var(--a-space-5)] text-center text-a-fg-muted">
        Chargement…
      </div>
    );
  }

  if (online && passkeysEnrolled && !showPassword) {
    return (
      <div className="w-full space-y-4 rounded-[var(--a-radius-md)] bg-a-surface-2 p-[var(--a-space-5)]">
        <div className="flex items-center gap-2 text-a-fg">
          <Fingerprint className="h-5 w-5 text-a-accent" strokeWidth={1.75} />
          <p className="text-[length:var(--a-text-sm)] font-medium">
            Connexion par clé d’accès
          </p>
        </div>
        <p className="text-[length:var(--a-text-xs)] leading-relaxed text-a-fg-muted">
          Un seul geste : Windows Hello, empreinte ou Face ID. Aucun mot de
          passe n’est demandé en ligne.
        </p>

        {passkeyError ? (
          <p
            className="rounded-[10px] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg"
            role="alert"
          >
            {passkeyError}
          </p>
        ) : null}

        <AButton
          type="button"
          className="w-full"
          disabled={passkeyPhase === "busy"}
          onClick={() => void loginWithPasskey()}
        >
          {passkeyPhase === "busy" ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Vérification…
            </span>
          ) : passkeyError ? (
            "Réessayer avec ma clé d’accès"
          ) : (
            "Se connecter avec ma clé d’accès"
          )}
        </AButton>

        {passkeyError ? (
          <button
            type="button"
            className="w-full text-[length:var(--a-text-xs)] text-a-fg-subtle hover:text-a-fg"
            onClick={() => {
              setPasskeyError(null);
              setPasskeyPhase("idle");
            }}
          >
            ← Retour
          </button>
        ) : null}

        <button
          type="button"
          className="w-full text-[length:var(--a-text-xs)] text-a-fg-subtle hover:text-a-fg"
          onClick={() => {
            setShowPassword(true);
            setPasskeyError(null);
            setPasskeyPhase("idle");
            backToPassword();
          }}
        >
          Utiliser le mot de passe et le code TOTP
        </button>

        <p className="text-center text-[length:var(--a-text-xs)] text-a-fg-subtle">
          Clés de secours : uniquement depuis le poste serveur.
        </p>
      </div>
    );
  }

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
          {step !== "password" ? (
            <button
              type="button"
              className="text-[length:var(--a-text-xs)] text-a-fg-subtle hover:text-a-fg"
              onClick={backToPassword}
            >
              ← Retour à la connexion
            </button>
          ) : null}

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
              {online && passkeysEnrolled ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 text-[length:var(--a-text-xs)] text-a-accent hover:underline"
                  onClick={() => {
                    setShowPassword(false);
                    setError(null);
                  }}
                >
                  <Fingerprint className="h-3.5 w-3.5" aria-hidden />
                  Revenir à la clé d’accès
                </button>
              ) : null}
            </>
          ) : step === "mfa" ? (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="sa-mfa"
                  className="text-[length:var(--a-text-sm)]"
                >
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
              <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                Code ouvert dans votre application d’authentification. Une faute
                de frappe ? Revenez au mot de passe puis réessayez.
              </p>
            </>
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

          {step === "password" ? (
            <div className="space-y-2 text-center text-[length:var(--a-text-xs)] text-a-fg-subtle">
              {online && passkeysEnrolled ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 text-a-accent hover:underline"
                  onClick={() => {
                    setShowPassword(false);
                    setError(null);
                  }}
                >
                  <Fingerprint className="h-3.5 w-3.5" aria-hidden />
                  Clé d’accès
                </button>
              ) : null}
              {!online ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-a-accent hover:underline"
                  onClick={() => {
                    setError(null);
                    setStep("recovery");
                  }}
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden />
                  Utiliser les clés de secours
                </button>
              ) : (
                <p>Clés de secours : uniquement depuis le poste serveur.</p>
              )}
            </div>
          ) : null}
        </form>
      )}
      <p className="text-center text-[length:var(--a-text-xs)] text-a-fg-subtle">
        Accès réservé · identifiants hors application (MFA obligatoire).
        <br />
        Après connexion →{" "}
        <span className="a-mono text-a-accent">{SA_REPAIR_PATH}</span>
        {online ? (
          <>
            <br />
            <Link
              href="/super-admin/passkey/enroll"
              className="mt-1 inline-block text-a-fg-subtle hover:text-a-fg"
            >
              Enrôler un nouvel appareil (code requis)
            </Link>
          </>
        ) : (
          <>
            <br />
            <Link
              href="/super-admin/passkeys"
              className="mt-1 inline-block text-a-fg-subtle hover:text-a-fg"
            >
              Appareils et clés d’accès
            </Link>
          </>
        )}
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

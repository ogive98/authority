"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { AInput } from "@/components/a/a-input";
import { BrandLoginFrame } from "@/components/brand/brand-login-frame";
import {
  EMPLOYEE_PORTAL_API,
  EMPLOYEE_PORTAL_HOME_PATH,
} from "@/lib/employee-portal";

const DEMO_HINT =
  process.env.NODE_ENV === "development"
    ? { email: "demo@authority.local", password: "DemoPass123!" }
    : null;

function errorMessage(body: { message?: string | string[] }): string {
  if (Array.isArray(body.message)) return body.message.join(" ");
  if (typeof body.message === "string" && body.message.trim()) {
    return body.message;
  }
  return "Connexion refusée.";
}

export default function EmployeePortalLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState(DEMO_HINT?.email ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(EMPLOYEE_PORTAL_API.login, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(12_000),
      });
      const body = (await res.json().catch(() => ({}))) as {
        message?: string | string[];
        realm?: string;
        code?: string;
      };
      if (res.ok && body.realm === "employee_portal") {
        router.replace(EMPLOYEE_PORTAL_HOME_PATH);
        router.refresh();
        return;
      }
      if (res.status === 403 && body.code === "IAM.LOCKED") {
        setError(
          "Compte verrouillé après trop d’échecs. Réessayez plus tard ou contactez un admin.",
        );
        return;
      }
      setError(errorMessage(body));
    } catch (err) {
      const timedOut =
        err instanceof DOMException && err.name === "TimeoutError";
      setError(
        timedOut
          ? "Délai dépassé — l’API ne répond pas. Vérifiez que le serveur AUTHORITY tourne."
          : "API indisponible. Vérifiez que le serveur AUTHORITY (API) tourne.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <BrandLoginFrame
      kicker="Espace salarié"
      subtitle="Congés salarié · session séparée du login métier"
      footer={
        DEMO_HINT ? (
          <p className="text-center text-[10px] leading-relaxed text-a-fg-subtle">
            Démo locale ·{" "}
            <span className="a-mono">
              {DEMO_HINT.email} · {DEMO_HINT.password}
            </span>{" "}
            · employé EMP-DEMO ·{" "}
            <Link href="/portal/login" className="text-a-accent hover:underline">
              portail client
            </Link>
          </p>
        ) : (
          <p className="text-center text-[10px] leading-relaxed text-a-fg-subtle">
            Accès réservé aux salariés liés Identity.
          </p>
        )
      }
    >
      <form onSubmit={submit} className="a-login-form space-y-3">
        <div className="a-login-card">
          <div className="a-login-field">
            <label
              htmlFor="employee-portal-email"
              className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
            >
              E-mail
            </label>
            <div className="a-login-input">
              <AInput
                id="employee-portal-email"
                type="email"
                autoComplete="username"
                className="a-input-plain"
                value={email}
                onChange={(ev) => setEmail(ev.target.value)}
                required
              />
              <span className="a-field-line" aria-hidden />
            </div>
            <p className="text-[10px] leading-relaxed text-a-fg-subtle">
              Compte Identity lié à une fiche employé (HrEmployee.userId).
            </p>
          </div>

          <div className="a-login-field">
            <label
              htmlFor="employee-portal-password"
              className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
            >
              Mot de passe
            </label>
            <div className="a-login-input relative">
              <AInput
                id="employee-portal-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className="a-input-plain pr-10"
                value={password}
                onChange={(ev) => setPassword(ev.target.value)}
                required
                minLength={8}
              />
              <button
                type="button"
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-a-fg-subtle transition-colors hover:text-a-fg"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword
                    ? "Masquer le mot de passe"
                    : "Afficher le mot de passe"
                }
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                )}
              </button>
              <span className="a-field-line" aria-hidden />
            </div>
          </div>
        </div>

        {error ? (
          <p
            className="border-l border-a-danger px-3 py-1 text-[10px] leading-relaxed text-a-danger-fg"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        <AButton type="submit" className="a-login-cta w-full" disabled={busy}>
          {busy ? "Connexion…" : "Se connecter"}
        </AButton>
      </form>
    </BrandLoginFrame>
  );
}

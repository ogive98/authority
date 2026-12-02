"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { AInput } from "@/components/a/a-input";
import { BrandLoginFrame } from "@/components/brand/brand-login-frame";
import { PORTAL_API, PORTAL_HOME_PATH } from "@/lib/customer-portal";

const DEMO_HINT =
  process.env.NODE_ENV === "development"
    ? { email: "portal@authority.local", password: "PortalPass123!" }
    : null;

function errorMessage(body: { message?: string | string[] }): string {
  if (Array.isArray(body.message)) return body.message.join(" ");
  if (typeof body.message === "string" && body.message.trim()) {
    return body.message;
  }
  return "Connexion refusée.";
}

export default function PortalLoginPage() {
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
      const res = await fetch(PORTAL_API.login, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        message?: string | string[];
        realm?: string;
      };
      if (res.ok && body.realm === "customer_portal") {
        router.replace(PORTAL_HOME_PATH);
        router.refresh();
        return;
      }
      setError(errorMessage(body));
    } catch {
      setError(
        "API indisponible. Vérifiez que le serveur AUTHORITY (API) tourne.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <BrandLoginFrame
      kicker="Espace client"
      subtitle="Connexion sécurisée · portail client B2B"
      footer={
        DEMO_HINT ? (
          <p className="text-center text-[10px] leading-relaxed text-a-fg-subtle">
            Démo locale ·{" "}
            <span className="a-mono">
              {DEMO_HINT.email} · {DEMO_HINT.password}
            </span>
            {" — "}
            <Link href="/portal/preview/journey" className="text-a-accent hover:underline">
              parcours colis
            </Link>
          </p>
        ) : (
          <p className="text-center text-[10px] leading-relaxed text-a-fg-subtle">
            Problème d&apos;accès ? Contactez votre interlocuteur commercial.{" "}
            <Link href="/portal/preview/journey" className="text-a-accent hover:underline">
              Exemple parcours
            </Link>
          </p>
        )
      }
    >
      <form onSubmit={submit} className="a-login-form space-y-3">
        <div className="a-login-card">
          <div className="a-login-field">
            <label
              htmlFor="portal-email"
              className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
            >
              E-mail professionnel
            </label>
            <div className="a-login-input">
              <AInput
                id="portal-email"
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
              Utilisez l&apos;adresse fournie par votre commercial / ADV.
            </p>
          </div>

          <div className="a-login-field">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="portal-password"
                className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
              >
                Mot de passe
              </label>
              <Link
                href="/portal/forgot-password"
                className="text-[10px] text-a-accent hover:underline"
              >
                Mot de passe oublié ?
              </Link>
            </div>
            <div className="a-login-input relative">
              <AInput
                id="portal-password"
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
            <p className="text-[10px] leading-relaxed text-a-fg-subtle">
              Au moins 8 caractères. Conservez-le confidentiel.
            </p>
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

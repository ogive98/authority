"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { AInput } from "@/components/a/a-input";
import { BrandLoginFrame } from "@/components/brand/brand-login-frame";

const STATUS_API = "/api/v1/setup/status";
const CREATE_API = "/api/v1/setup/super-admin";

type Phase = "checking" | "form" | "done" | "error";

interface SetupResult {
  username: string;
  email: string;
  otpauth: string;
  recoveryCodes: string[];
}

function messageOf(body: { message?: string | string[] }): string {
  if (Array.isArray(body.message)) return body.message.join(" ");
  if (typeof body.message === "string" && body.message.trim()) {
    return body.message;
  }
  return "Installation refusée.";
}

export default function SetupClient() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("checking");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SetupResult | null>(null);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(STATUS_API, { cache: "no-store", credentials: "include" })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as {
          needsSetup?: boolean;
        };
        if (cancelled) return;
        if (!res.ok) {
          setPhase("error");
        } else if (body.needsSetup === true) {
          setPhase("form");
        } else {
          router.replace("/super-admin/login");
        }
      })
      .catch(() => {
        if (!cancelled) setPhase("error");
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    if (!result) return;
    let cancelled = false;
    const uri = result.otpauth;
    try {
      setSecret(new URL(uri).searchParams.get("secret"));
    } catch {
      setSecret(null);
    }
    import("bwip-js/browser")
      .then((mod) => {
        const candidates = mod as unknown as {
          default?: { toSVG: (opts: Record<string, unknown>) => string };
          toSVG?: (opts: Record<string, unknown>) => string;
        };
        const bwip = candidates.default ?? candidates;
        if (!bwip.toSVG) return;
        const svg = bwip.toSVG({
          bcid: "qrcode",
          text: uri,
          scale: 4,
          paddingwidth: 2,
          paddingheight: 2,
        });
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [result]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("Les deux mots de passe diffèrent.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(CREATE_API, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ username, password }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        message?: string | string[];
      };
      if (res.ok) {
        setResult(body as SetupResult);
        setPassword("");
        setConfirm("");
        setPhase("done");
        return;
      }
      setError(messageOf(body));
    } catch {
      setError(
        "API indisponible. Vérifiez que le serveur AUTHORITY (API) tourne.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function copySecret() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <BrandLoginFrame
      kicker="Première installation"
      subtitle="Créez le compte propriétaire de cette installation"
      footer={
        <p className="text-center text-[10px] leading-relaxed text-a-fg-subtle">
          Cette page se verrouille définitivement une fois le compte créé.{" "}
          <Link href="/login" className="text-a-accent hover:underline">
            Accès ERP
          </Link>
        </p>
      }
    >
      {phase === "checking" ? (
        <p className="py-6 text-center text-[11px] text-a-fg-subtle">
          Vérification de l&apos;installation…
        </p>
      ) : null}

      {phase === "error" ? (
        <div className="space-y-3">
          <p
            className="border-l border-a-danger px-3 py-1 text-[10px] leading-relaxed text-a-danger-fg"
            role="alert"
          >
            Impossible de joindre le service d&apos;installation. Vérifiez que
            l&apos;API AUTHORITY tourne, puis réessayez.
          </p>
          <AButton
            type="button"
            className="a-login-cta w-full"
            onClick={() => window.location.reload()}
          >
            Réessayer
          </AButton>
        </div>
      ) : null}

      {phase === "form" ? (
        <form onSubmit={submit} className="a-login-form space-y-3">
          <div className="a-login-card">
            <div className="a-login-field">
              <label
                htmlFor="setup-username"
                className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
              >
                Identifiant du propriétaire
              </label>
              <div className="a-login-input">
                <AInput
                  id="setup-username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="a-input-plain"
                  value={username}
                  onChange={(ev) => setUsername(ev.target.value)}
                  required
                  minLength={3}
                  maxLength={64}
                  pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,63}"
                />
                <span className="a-field-line" aria-hidden />
              </div>
              <p className="text-[10px] leading-relaxed text-a-fg-subtle">
                3 à 64 caractères : lettres, chiffres, point, tiret, underscore.
              </p>
            </div>

            <div className="a-login-field">
              <label
                htmlFor="setup-password"
                className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
              >
                Mot de passe
              </label>
              <div className="a-login-input relative">
                <AInput
                  id="setup-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  className="a-input-plain pr-10"
                  value={password}
                  onChange={(ev) => setPassword(ev.target.value)}
                  required
                  minLength={8}
                  maxLength={128}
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

            <div className="a-login-field">
              <label
                htmlFor="setup-confirm"
                className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
              >
                Confirmation
              </label>
              <div className="a-login-input relative">
                <AInput
                  id="setup-confirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  className="a-input-plain pr-10"
                  value={confirm}
                  onChange={(ev) => setConfirm(ev.target.value)}
                  required
                  minLength={8}
                  maxLength={128}
                />
                <span className="a-field-line" aria-hidden />
              </div>
              <p className="text-[10px] leading-relaxed text-a-fg-subtle">
                Au moins 8 caractères, sans votre identifiant ni un mot de passe
                courant.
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
            {busy ? "Création…" : "Créer le compte propriétaire"}
          </AButton>
        </form>
      ) : null}

      {phase === "done" && result ? (
        <div className="space-y-3">
          <div className="a-login-card space-y-3">
            <p className="text-[11px] leading-relaxed text-a-fg">
              Compte <span className="a-mono">{result.username}</span> créé. Scannez ce
              QR code avec votre application d&apos;authentification (Google
              Authenticator, Microsoft Authenticator…) — il ne sera plus affiché.
            </p>
            <div className="flex justify-center rounded border border-a-border bg-white p-3">
              {qrSvg ? (
                <div
                  className="h-40 w-40 [&>svg]:h-full [&>svg]:w-full"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              ) : (
                <p className="py-8 text-center text-[10px] text-a-fg-subtle">
                  Génération du QR code…
                </p>
              )}
            </div>
            {secret ? (
              <div className="space-y-1">
                <p className="text-[10px] uppercase tracking-[0.14em] text-a-fg-subtle">
                  Saisie manuelle
                </p>
                <div className="flex items-center gap-2">
                  <code className="a-mono flex-1 break-all rounded border border-a-border px-2 py-1 text-[11px]">
                    {secret}
                  </code>
                  <button
                    type="button"
                    className="rounded border border-a-border px-2 py-1 text-[10px] transition-colors hover:text-a-accent"
                    onClick={copySecret}
                  >
                    {copied ? "Copié" : "Copier"}
                  </button>
                </div>
              </div>
            ) : null}
            <p className="text-[10px] leading-relaxed text-a-fg-subtle">
              En production, ce code TOTP sera demandé à chaque connexion
              super admin. Ce secret est propre à cette installation.
            </p>
          </div>
          <div className="a-login-card space-y-2">
            <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle">
              Clés de secours de cette installation
            </p>
            <p className="text-[11px] leading-relaxed text-a-fg">
              Si vous perdez l&apos;application d&apos;authentification, ces
              trois clés permettent une connexion de secours sur ce poste. Elles
              ne seront plus jamais affichées : notez-les hors ligne.
            </p>
            <div className="grid gap-1">
              {result.recoveryCodes.map((code, index) => (
                <code
                  key={code}
                  className="a-mono rounded border border-a-border px-2 py-1 text-center text-[12px] tracking-[0.12em]"
                >
                  {index + 1}. {code}
                </code>
              ))}
            </div>
            <p className="text-[10px] leading-relaxed text-a-fg-subtle">
              Chaque utilisation consomme les trois clés et en génère trois
              nouvelles.
            </p>
          </div>
          <AButton
            type="button"
            className="a-login-cta w-full"
            onClick={() => router.replace("/super-admin/login")}
          >
            Aller à la connexion super admin
          </AButton>
        </div>
      ) : null}
    </BrandLoginFrame>
  );
}

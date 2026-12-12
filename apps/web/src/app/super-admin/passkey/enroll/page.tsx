"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fingerprint, Loader2, ShieldCheck } from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { AInput } from "@/components/a/a-input";
import { BrandLoginFrame } from "@/components/brand/brand-login-frame";

type Step = "code" | "label" | "done";

function messageOf(body: { message?: string | string[] }): string | null {
  if (Array.isArray(body.message)) return body.message.join(" ");
  if (typeof body.message === "string" && body.message.trim()) {
    return body.message;
  }
  return null;
}

function EnrollForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [step, setStep] = useState<Step>("code");
  const [code, setCode] = useState("");
  const [label, setLabel] = useState("PC portable");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [options, setOptions] = useState<unknown>(null);
  const [deviceLabel, setDeviceLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const initial =
      searchParams.get("t") ?? searchParams.get("code") ?? "";
    if (initial) setCode(initial.trim().toUpperCase());

    const host = window.location.hostname;
    const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
    const insecure =
      window.location.protocol !== "https:" &&
      host !== "localhost" &&
      host !== "127.0.0.1";
    if (isIp) {
      setWarning(
        "Cette page est ouverte via une adresse IP. Les clés d’accès exigent le nom Tailscale (https://…ts.net) : ouvrez ce lien depuis l’adresse affichée sur la console.",
      );
    } else if (insecure) {
      setWarning(
        "La connexion n’est pas chiffrée. Activez le service HTTPS Tailscale avant d’enregistrer une clé d’accès.",
      );
    }

    if (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      setLabel("Smartphone");
    }
  }, [searchParams]);

  function resetToCode() {
    setStep("code");
    setChallengeId(null);
    setOptions(null);
    setError(null);
  }

  async function begin() {
    const normalized = code.trim().toUpperCase();
    if (normalized.length < 6) {
      setError("Saisissez le code à 10 caractères affiché sur la console.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/super-admin/v1/passkeys/enroll/options", {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code: normalized }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        message?: string | string[];
        challengeId?: string;
        options?: unknown;
      };
      if (!res.ok || !body.challengeId || !body.options) {
        setError(
          messageOf(body) ??
            "Code refusé. Vérifiez les 10 caractères, ou demandez un nouveau code depuis la console.",
        );
        return;
      }
      setChallengeId(body.challengeId);
      setOptions(body.options);
      setError(null);
      setStep("label");
    } catch {
      setError(
        "API indisponible. Vérifiez que le serveur AUTHORITY tourne, puis réessayez.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createPasskey() {
    if (!challengeId || !options) {
      void begin();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { startRegistration } = await import("@simplewebauthn/browser");
      let registration: unknown;
      try {
        registration = await startRegistration(
          options as Parameters<typeof startRegistration>[0],
        );
      } catch {
        setError(
          "Création annulée ou refusée par l’appareil. Rien n’a été consommé : vous pouvez réessayer, ou revenir au code.",
        );
        return;
      }

      const res = await fetch("/api/super-admin/v1/passkeys/enroll/verify", {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          challengeId,
          response: registration,
          label: label.trim() || "Appareil",
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        message?: string | string[];
        verified?: boolean;
        device?: { label?: string };
      };
      if (res.ok && body.verified) {
        setDeviceLabel(body.device?.label ?? label.trim() ?? "Appareil");
        setError(null);
        setStep("done");
        return;
      }
      setError(
        messageOf(body) ??
          "Enregistrement refusé. Réessayez, ou demandez un nouveau code si la session a expiré.",
      );
    } catch {
      setError(
        "API indisponible. Vérifiez que le serveur AUTHORITY tourne, puis réessayez.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <BrandLoginFrame
      kicker="Enrôlement super-admin"
      subtitle="Ajoutez une clé d’accès à cet appareil"
      footer={
        <p className="text-center text-[10px] leading-relaxed text-a-fg-subtle">
          Aucune biométrie n’est transmise : seule la clé publique est
          enregistrée.{" "}
          <Link
            href="/super-admin/login"
            className="text-a-accent hover:underline"
          >
            Retour à la connexion
          </Link>
        </p>
      }
    >
      {warning ? (
        <p
          className="mb-3 w-full rounded-[10px] border border-a-warning/40 bg-a-warning-soft px-3 py-2 text-[10px] leading-relaxed text-a-warning-fg"
          role="status"
        >
          {warning}
        </p>
      ) : null}

      {step === "code" ? (
        <div className="w-full space-y-3 rounded-[var(--a-radius-md)] bg-a-surface-2 p-[var(--a-space-5)]">
          <p className="text-[length:var(--a-text-sm)] text-a-fg">
            Saisissez le code affiché sur la console locale
          </p>
          <p className="text-[length:var(--a-text-xs)] leading-relaxed text-a-fg-muted">
            Le code est valable 10 minutes et ne sert qu’une fois. Une faute de
            frappe ne bloque rien : corrigez et réessayez.
          </p>
          <div className="space-y-1.5">
            <label htmlFor="enroll-code" className="text-[length:var(--a-text-sm)]">
              Code d’enrôlement
            </label>
            <AInput
              id="enroll-code"
              type="text"
              autoComplete="one-time-code"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              className="a-mono uppercase tracking-[0.18em]"
              value={code}
              onChange={(ev) => setCode(ev.target.value.toUpperCase())}
              maxLength={32}
              required
            />
          </div>

          {error ? (
            <p
              className="rounded-[10px] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <AButton
            type="button"
            className="w-full"
            disabled={busy}
            onClick={() => void begin()}
          >
            {busy ? "Vérification…" : "Continuer"}
          </AButton>

          {error ? (
            <button
              type="button"
              className="w-full text-[length:var(--a-text-xs)] text-a-fg-subtle hover:text-a-fg"
              onClick={() => router.replace("/super-admin/login")}
            >
              ← Annuler et revenir à la connexion
            </button>
          ) : null}
        </div>
      ) : step === "label" ? (
        <div className="w-full space-y-3 rounded-[var(--a-radius-md)] bg-a-surface-2 p-[var(--a-space-5)]">
          <button
            type="button"
            className="text-[length:var(--a-text-xs)] text-a-fg-subtle hover:text-a-fg"
            onClick={resetToCode}
            disabled={busy}
          >
            ← Modifier le code
          </button>

          <p className="text-[length:var(--a-text-sm)] text-a-fg">
            Nommez cet appareil
          </p>
          <p className="text-[length:var(--a-text-xs)] leading-relaxed text-a-fg-muted">
            Ce nom apparaîtra dans la console pour révoquer la clé si l’appareil
            est perdu.
          </p>
          <div className="space-y-1.5">
            <label
              htmlFor="enroll-label"
              className="text-[length:var(--a-text-sm)]"
            >
              Appareil
            </label>
            <AInput
              id="enroll-label"
              type="text"
              value={label}
              onChange={(ev) => setLabel(ev.target.value)}
              maxLength={64}
              required
            />
          </div>

          {error ? (
            <p
              className="rounded-[10px] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <AButton
            type="button"
            className="w-full"
            disabled={busy}
            onClick={() => void createPasskey()}
          >
            {busy ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Enregistrement…
              </span>
            ) : (
              <span className="inline-flex items-center gap-2">
                <Fingerprint className="h-4 w-4" aria-hidden />
                Créer la clé d’accès
              </span>
            )}
          </AButton>

          {error ? (
            <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Vous pouvez réessayer ou revenir au code : le code reste valable
              jusqu’à son utilisation.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="w-full space-y-5 rounded-[var(--a-radius-md)] bg-a-surface-2 p-[var(--a-space-5)] text-center">
          <ShieldCheck
            className="mx-auto h-10 w-10 text-a-success"
            strokeWidth={1.5}
            aria-hidden
          />
          <div>
            <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
              Appareil enregistré
            </p>
            <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
              {deviceLabel} peut maintenant se connecter sans mot de passe.
            </p>
          </div>
          <AButton
            type="button"
            className="w-full"
            onClick={() => router.replace("/super-admin/login")}
          >
            Aller à la connexion
          </AButton>
          <Link
            href="/super-admin/login"
            className="block text-[length:var(--a-text-xs)] text-a-fg-subtle hover:text-a-fg"
          >
            Retour
          </Link>
        </div>
      )}
    </BrandLoginFrame>
  );
}

export default function PasskeyEnrollPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-a-surface-1 text-a-fg-muted">
          Chargement…
        </div>
      }
    >
      <EnrollForm />
    </Suspense>
  );
}

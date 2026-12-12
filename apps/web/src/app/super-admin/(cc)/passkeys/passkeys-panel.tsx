"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Fingerprint,
  KeyRound,
  Loader2,
  ShieldOff,
  Smartphone,
} from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { AInput } from "@/components/a/a-input";

type Device = {
  id: string;
  label: string;
  deviceType: string | null;
  backedUp: boolean;
  status: string;
  createdAt: string;
  lastUsedAt: string | null;
};

type Enrollment = {
  code: string;
  expiresAt: string;
};

function messageOf(body: { message?: string | string[] }): string | null {
  if (Array.isArray(body.message)) return body.message.join(" ");
  if (typeof body.message === "string" && body.message.trim()) {
    return body.message;
  }
  return null;
}

function isIpHost(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

export function PasskeysPanel() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [open, setOpen] = useState(false);
  const [stepUpCode, setStepUpCode] = useState("");
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [baseUrl, setBaseUrl] = useState<string | null>(null);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
  const [revokeBusy, setRevokeBusy] = useState<string | null>(null);

  const enrollmentLink = enrollment
    ? baseUrl
      ? `${baseUrl}/super-admin/passkey/enroll?t=${enrollment.code}`
      : null
    : null;

  const loadDevices = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/super-admin/v1/passkeys/credentials", {
        cache: "no-store",
        credentials: "include",
      });
      const body = (await res.json().catch(() => ({}))) as {
        devices?: Device[];
        message?: string | string[];
      };
      if (!res.ok) {
        setLoadError(messageOf(body) ?? "Liste des appareils indisponible.");
        return;
      }
      setDevices(body.devices ?? []);
    } catch {
      setLoadError("API indisponible.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  useEffect(() => {
    const current = window.location;
    const currentOk =
      current.protocol === "https:" && !isIpHost(current.hostname);
    if (currentOk) setBaseUrl(current.origin);

    const bridge = window.electronAPI?.remote;
    if (!bridge) return;
    bridge
      .status({ force: true })
      .then((res) => {
        const url = res.ok ? res.data?.url : null;
        if (url) setBaseUrl(url.replace(/\/+$/, ""));
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!enrollment) {
      setRemaining(null);
      return;
    }
    const expires = new Date(enrollment.expiresAt).getTime();
    const tick = () => {
      setRemaining(Math.max(0, Math.round((expires - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [enrollment]);

  useEffect(() => {
    if (!enrollmentLink) {
      setQrSvg(null);
      return;
    }
    let cancelled = false;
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
          text: enrollmentLink,
          scale: 4,
          paddingwidth: 2,
          paddingheight: 2,
        });
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [enrollmentLink]);

  async function generateEnrollment() {
    setEnrollBusy(true);
    setEnrollError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/super-admin/v1/passkeys/enrollment", {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ stepUpCode: stepUpCode.trim() || undefined }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        code?: string;
        expiresAt?: string;
        message?: string | string[];
      };
      if (!res.ok || !body.code || !body.expiresAt) {
        setEnrollError(
          messageOf(body) ??
            "Génération refusée. En production, un code TOTP est exigé.",
        );
        return;
      }
      setStepUpCode("");
      setEnrollment({ code: body.code, expiresAt: body.expiresAt });
    } catch {
      setEnrollError("API indisponible.");
    } finally {
      setEnrollBusy(false);
    }
  }

  async function revoke(id: string) {
    setRevokeBusy(id);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/super-admin/v1/passkeys/credentials/${id}`,
        { method: "DELETE", credentials: "include" },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          message?: string | string[];
        };
        setLoadError(messageOf(body) ?? "Révocation impossible.");
        return;
      }
      setConfirmRevoke(null);
      await loadDevices();
    } catch {
      setLoadError("API indisponible.");
    } finally {
      setRevokeBusy(null);
    }
  }

  async function copy(value: string, message: string) {
    setNotice(null);
    try {
      await navigator.clipboard.writeText(value);
      setNotice(message);
    } catch {
      setNotice("Copie impossible depuis cette fenêtre.");
    }
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href="/super-admin"
            className="text-[length:var(--a-text-xs)] text-a-fg-subtle hover:text-a-fg"
          >
            ← Retour à l’accueil
          </Link>
          <h1 className="mt-2 flex items-center gap-2 text-[length:var(--a-text-lg)] font-medium text-a-fg">
            <Fingerprint className="h-5 w-5 text-a-accent" strokeWidth={1.75} />
            Appareils et clés d’accès
          </h1>
          <p className="mt-1 max-w-2xl text-[length:var(--a-text-xs)] leading-relaxed text-a-fg-muted">
            Le super-admin unique se connecte en ligne avec une clé d’accès
            (Windows Hello, empreinte, Face ID) via le tailnet. Aucun mot de
            passe, aucune biométrie ne quitte l’appareil.
          </p>
        </div>
        <AButton
          type="button"
          size="sm"
          onClick={() => {
            setOpen((current) => !current);
            setEnrollError(null);
          }}
        >
          {open ? "Fermer" : "Ajouter un appareil"}
        </AButton>
      </div>

      {open ? (
        <section className="space-y-3 rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2 p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
              1. Générer un code d’enrôlement
            </p>
            {enrollment && remaining !== null ? (
              <span
                className={
                  remaining > 0
                    ? "a-mono text-[length:var(--a-text-xs)] text-a-fg-muted"
                    : "a-mono text-[length:var(--a-text-xs)] text-a-danger"
                }
              >
                {remaining > 0
                  ? `expire dans ${Math.floor(remaining / 60)}:${String(
                      remaining % 60,
                    ).padStart(2, "0")}`
                  : "code expiré"}
              </span>
            ) : null}
          </div>
          <p className="text-[length:var(--a-text-xs)] leading-relaxed text-a-fg-muted">
            Confirmez avec votre code TOTP (obligatoire en production), puis
            ouvrez le lien ou scannez le QR sur l’appareil à enrôler. Le code
            est valable 10 minutes, à usage unique.
          </p>

          <div className="flex flex-wrap items-end gap-2">
            <div className="w-40 space-y-1">
              <label
                htmlFor="pk-stepup"
                className="text-[length:var(--a-text-xs)] text-a-fg-muted"
              >
                Code TOTP
              </label>
              <AInput
                id="pk-stepup"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={stepUpCode}
                onChange={(ev) => setStepUpCode(ev.target.value)}
                maxLength={8}
                placeholder="123456"
              />
            </div>
            <AButton
              type="button"
              size="sm"
              disabled={enrollBusy}
              onClick={() => void generateEnrollment()}
            >
              {enrollBusy ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Génération…
                </span>
              ) : enrollment ? (
                "Régénérer le code"
              ) : (
                "Générer le code"
              )}
            </AButton>
            {enrollment ? (
              <AButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setEnrollment(null);
                  setEnrollError(null);
                  setNotice(null);
                }}
              >
                Masquer
              </AButton>
            ) : null}
          </div>

          {enrollError ? (
            <p className="text-[length:var(--a-text-xs)] text-a-danger" role="alert">
              {enrollError}
            </p>
          ) : null}

          {enrollment ? (
            <div className="space-y-3 rounded-[var(--a-radius-md)] bg-a-surface-1 p-3">
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                2. Sur l’appareil, ouvrez cette adresse (même tailnet) :
              </p>
              {enrollmentLink ? (
                <>
                  <code className="a-mono block break-all rounded-[8px] border border-a-border px-2 py-1.5 text-[length:var(--a-text-xs)] text-a-fg">
                    {enrollmentLink}
                  </code>
                  <div className="flex flex-wrap items-center gap-2">
                    <AButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void copy(enrollmentLink, "Lien copié.")
                      }
                    >
                      Copier le lien
                    </AButton>
                    {qrSvg ? (
                      <div
                        className="h-36 w-36 rounded border border-a-border bg-white p-2 [&>svg]:h-full [&>svg]:w-full"
                        dangerouslySetInnerHTML={{ __html: qrSvg }}
                      />
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="text-[length:var(--a-text-xs)] leading-relaxed text-a-warning-fg">
                  Adresse tailnet indisponible sur ce poste. Activez Préférences
                  → Poste → Accès distant (Tailscale), ou ouvrez manuellement
                  https://…ts.net/super-admin/passkey/enroll sur l’appareil et
                  saisissez le code ci-dessous.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Code de secours à saisir :
                </span>
                <code className="a-mono rounded border border-a-border px-2 py-1 text-[14px] tracking-[0.2em] text-a-fg">
                  {enrollment.code}
                </code>
                <button
                  type="button"
                  className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
                  onClick={() =>
                    void copy(enrollment.code, "Code copié.")
                  }
                >
                  Copier
                </button>
              </div>
            </div>
          ) : null}

          {notice ? (
            <p className="text-[length:var(--a-text-xs)] text-a-fg-muted" role="status">
              {notice}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2">
        <div className="flex items-center justify-between border-b border-a-border px-4 py-3">
          <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
            Appareils autorisés
          </p>
          <button
            type="button"
            className="text-[length:var(--a-text-xs)] text-a-fg-subtle hover:text-a-fg"
            onClick={() => void loadDevices()}
            disabled={loading}
          >
            {loading ? "Actualisation…" : "Actualiser"}
          </button>
        </div>

        {loadError ? (
          <p className="px-4 py-3 text-[length:var(--a-text-xs)] text-a-danger" role="alert">
            {loadError}
          </p>
        ) : null}

        {!loading && devices.length === 0 ? (
          <p className="px-4 py-6 text-center text-[length:var(--a-text-xs)] text-a-fg-muted">
            Aucun appareil. Générez un code, puis ouvrez le lien sur le PC
            portable ou le smartphone.
          </p>
        ) : null}

        <ul className="divide-y divide-a-border">
          {devices.map((device) => {
            const revoked = device.status === "REVOKED";
            return (
              <li
                key={device.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-a-accent-muted text-a-accent">
                    {device.deviceType === "singleDevice" ? (
                      <KeyRound className="h-4 w-4" aria-hidden />
                    ) : (
                      <Smartphone className="h-4 w-4" aria-hidden />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[length:var(--a-text-sm)] text-a-fg">
                      {device.label}
                      {revoked ? (
                        <span className="ml-2 rounded-full border border-a-border px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-a-fg-subtle">
                          révoqué
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      Ajouté le {formatDate(device.createdAt)} · Dernière
                      connexion {formatDate(device.lastUsedAt)}
                    </p>
                  </div>
                </div>

                {!revoked ? (
                  confirmRevoke === device.id ? (
                    <div className="flex items-center gap-2">
                      <AButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={revokeBusy === device.id}
                        onClick={() => void revoke(device.id)}
                      >
                        {revokeBusy === device.id ? "…" : "Confirmer"}
                      </AButton>
                      <AButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setConfirmRevoke(null)}
                      >
                        Annuler
                      </AButton>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 text-[length:var(--a-text-xs)] text-a-danger hover:underline"
                      onClick={() => setConfirmRevoke(device.id)}
                    >
                      <ShieldOff className="h-3.5 w-3.5" aria-hidden />
                      Révoquer
                    </button>
                  )
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <p className="text-[length:var(--a-text-xs)] leading-relaxed text-a-fg-subtle">
        Un appareil révoqué ne peut plus se connecter. Les sessions ouvertes
        expirent d’elles-mêmes après 15 minutes. Si tous les appareils sont
        perdus, la connexion se fait uniquement depuis le poste serveur
        (mot de passe + TOTP, ou clés de secours).
      </p>
    </div>
  );
}

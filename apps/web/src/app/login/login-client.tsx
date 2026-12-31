"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { Eye, EyeOff, HelpCircle, X } from "lucide-react";
import { AInput } from "@/components/a/a-input";
import { ASkipLink } from "@/components/a/a-skip-link";
import { AuthRider } from "@/components/brand/auth-rider";
import { BrandReveal } from "@/components/brand/brand-reveal";
import { DotField } from "@/components/brand/dot-field";
import {
  EntryLaunch,
  prefersReducedMotion,
  requestEntryReveal,
} from "@/components/brand/entry-experience";
import {
  listAssignedCompanies,
  loginBusiness,
  safeBusinessNext,
  setBusinessCompanyContext,
} from "@/lib/business-auth";
import { useUiT } from "@/lib/i18n/route-labels";
import { useLocaleStore } from "@/stores/locale-store";

const PANEL_EXIT_MS = 640;
const BLACK_HOLD_MS = 480;

type EntryPhase = "idle" | "exiting" | "launching";

export default function BusinessLoginPage() {
  const router = useRouter();
  const search = useSearchParams();
  const { t } = useUiT();
  const locale = useLocaleStore((s) => s.locale);
  const setLocale = useLocaleStore((s) => s.setLocale);
  const version = useMemo(() => {
    const raw = search.get("ver")?.trim() ?? "";
    return /^[0-9A-Za-z.+-]{1,24}$/.test(raw) ? raw : "";
  }, [search]);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (!helpOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setHelpOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [helpOpen]);
  const nextPath = useMemo(
    () => safeBusinessNext(search.get("next")),
    [search],
  );
  const invitedOk = search.get("invited") === "1";
  const emailFromInvite = search.get("email")?.trim() ?? "";
  const bootSeed = useMemo(() => {
    const raw = search.get("boot");
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) >>> 0 : null;
  }, [search]);
  const fromSplash = bootSeed !== null;

  const [email, setEmail] = useState(emailFromInvite);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<EntryPhase>("idle");
  const timers = useRef<number[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach((id) => window.clearTimeout(id));
    },
    [],
  );

  async function finishWithCompany(companyId: string) {
    const ctx = await setBusinessCompanyContext(companyId);
    if (!ctx.ok) {
      setError(ctx.message);
      return;
    }
    if (prefersReducedMotion()) {
      router.replace(nextPath);
      return;
    }
    // Le pilote sort de l'écran en refermant le panneau blanc ; l'écran noir
    // (grille + constellations) s'installe un instant avant l'écran blanc
    // AUTHORITY. La navigation démarre avec lui : le shell reprend
    // l'animation de lancement là où elle en est puis révèle le dashboard.
    setPhase("exiting");
    timers.current.push(
      window.setTimeout(() => {
        setPhase("launching");
        requestEntryReveal();
        router.replace(nextPath);
      }, PANEL_EXIT_MS + BLACK_HOLD_MS),
    );
  }

  async function afterLogin() {
    const cos = await listAssignedCompanies();
    if (!cos.ok) {
      setError(cos.message);
      return;
    }
    const company = cos.data.find((c) => c.status === "ACTIVE") ?? cos.data[0];
    if (!company) {
      setError(t("Aucune société assignée à ce compte."));
      return;
    }
    await finishWithCompany(company.id);
  }

  async function submitCredentials(e: FormEvent) {
    e.preventDefault();
    if (busy || phase !== "idle") return;
    setBusy(true);
    setError(null);
    try {
      const res = await loginBusiness({ email: email.trim(), password });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      await afterLogin();
    } finally {
      setBusy(false);
    }
  }

  const leaving = phase !== "idle";
  const splitClassName = leaving
    ? "a-auth-split a-auth-boot a-auth-leaving"
    : "a-auth-split a-auth-boot";

  return (
    <div className={splitClassName}>
      <section className="a-auth-brand" data-theme="dark" aria-hidden="true">
        <DotField
          fillParent
          constellations
          comet
          seed={bootSeed ?? undefined}
          instant={fromSplash}
        />
        <div className="a-auth-brand__stage">
          <BrandReveal
            className="w-full"
            instant={fromSplash}
          left={
            <Image
              src="/brand/company-logo.png"
              alt="Fattorie Covelli"
              width={200}
              height={56}
              className="a-brand-logo h-10 w-auto object-contain sm:h-11"
              priority
              suppressHydrationWarning
            />
          }
          right={
            <span className="flex flex-col items-start leading-none">
              <span className="text-[8px] font-medium uppercase tracking-[0.18em] text-a-fg-subtle">
                Powered by
              </span>
              <Image
                src="/brand/authority-wordmark.svg"
                alt="AUTHORITY"
                width={695}
                height={82}
                className="mt-1.5 h-[15px] w-auto"
                unoptimized
                priority
              />
            </span>
          }
          />
        </div>
      </section>

      <section className="a-auth-panel" data-theme="light">
        <div className="a-auth-tools">
          <button
            type="button"
            className="a-auth-tool"
            onClick={() => setHelpOpen(true)}
            aria-haspopup="dialog"
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden />
            <span>{t("Aide")}</span>
          </button>
          <div
            className="a-lang-switch"
            role="group"
            aria-label={t("Langue de l'interface")}
          >
            <button
              type="button"
              className="a-lang-switch__btn"
              aria-pressed={locale === "fr"}
              aria-label={t("Passer en français")}
              onClick={() => setLocale("fr")}
            >
              FR
            </button>
            <span className="a-lang-switch__sep" aria-hidden />
            <button
              type="button"
              className="a-lang-switch__btn"
              aria-pressed={locale === "it"}
              aria-label={t("Passer en italien")}
              onClick={() => setLocale("it")}
            >
              IT
            </button>
          </div>
        </div>
        <ASkipLink href="#login" />
        <main id="login" className="a-auth-panel__inner">
        <p
          className="a-login-enter text-center text-[10px] font-medium uppercase tracking-[0.2em] text-a-fg-subtle"
          style={{ animationDelay: "2260ms" }}
        >
          {t("Espace métier")}
        </p>
        {invitedOk ? (
          <p
            className="a-login-enter mt-4 w-full border-l border-a-success px-3 py-1.5 text-[10px] leading-relaxed text-a-success-fg"
            style={{ animationDelay: "2380ms" }}
            role="status"
          >
            {t("Compte activé. Connectez-vous avec le mot de passe choisi.")}
          </p>
        ) : null}

        <div
          className="a-login-enter mt-5 w-full"
          style={{ animationDelay: "2430ms" }}
        >
          <form
            onSubmit={(e) => void submitCredentials(e)}
            className="a-login-form space-y-3"
          >
              <div className="a-login-card">
                <div className="a-login-field">
                  <label
                    htmlFor="biz-email"
                    className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
                  >
                    {t("Identifiant ou e-mail")}
                  </label>
                  <div className="a-login-input">
                    <AInput
                      id="biz-email"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="a-input-plain"
                      value={email}
                      onChange={(ev) => setEmail(ev.target.value)}
                      required
                    />
                    <span className="a-field-line" aria-hidden />
                  </div>
                </div>

                <div className="a-login-field">
                  <label
                    htmlFor="biz-password"
                    className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
                  >
                    {t("Mot de passe")}
                  </label>
                  <div className="a-login-input relative">
                    <AInput
                      id="biz-password"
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
                          ? t("Masquer le mot de passe")
                          : t("Afficher le mot de passe")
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

              <AuthRider
                busy={busy}
                flying={leaving}
                label={t("Se connecter")}
                busyLabel={t("Connexion…")}
              />
          </form>
        </div>

        <p
          className="a-login-enter a-auth-version mt-6"
          style={{ animationDelay: "2650ms" }}
        >
          {version ? (
            <>
              <span className="a-auth-version__label">{t("Version")}</span>
              <span className="a-auth-version__num">v{version}</span>
            </>
          ) : null}
          <span className="a-auth-version__beta">beta</span>
        </p>

        <p
          className="a-login-enter mt-3 text-center text-[9px] tracking-[0.04em] text-a-fg-subtle/70"
          style={{ animationDelay: "2750ms" }}
        >
          © 2026 AUTHORITY ERP · Giorgio Golia · Ahmed Marzouk
        </p>
        </main>
        {helpOpen ? (
          <div
            className="a-help-overlay"
            data-theme="light"
            onClick={() => setHelpOpen(false)}
          >
            <div
              className="a-help-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="a-help-title"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className="a-help-dialog__close"
                onClick={() => setHelpOpen(false)}
                aria-label={t("Fermer l'aide")}
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
              <p className="a-help-dialog__kicker">
                {t("Aide et assistance")}
              </p>
              <h2 id="a-help-title" className="a-help-dialog__title">
                {t("Besoin d'aide ?")}
              </h2>
              <p className="a-help-dialog__text">
                {t(
                  "Pour toute question ou demande d'assistance, veuillez contacter l'éditeur d'AUTHORITY à l'adresse :",
                )}
              </p>
              <a
                className="a-help-dialog__mail"
                href="mailto:ogive98@gmail.com"
              >
                ogive98@gmail.com
              </a>
            </div>
          </div>
        ) : null}
      </section>
      {phase === "exiting" ? (
        <div className="a-auth-pilot__streaks" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
      ) : null}
      {phase === "launching" ? <EntryLaunch /> : null}
    </div>
  );
}

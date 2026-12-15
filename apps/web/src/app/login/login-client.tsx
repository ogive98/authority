"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { Eye, EyeOff, HelpCircle, X } from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { AInput } from "@/components/a/a-input";
import { ASkipLink } from "@/components/a/a-skip-link";
import { BrandReveal } from "@/components/brand/brand-reveal";
import { DotField } from "@/components/brand/dot-field";
import {
  EntryLaunch,
  prefersReducedMotion,
  requestEntryReveal,
} from "@/components/brand/entry-experience";
import {
  initialsFromName,
  listAssignedCompanies,
  loginBusiness,
  safeBusinessNext,
  setBusinessCompanyContext,
  type BusinessCompany,
} from "@/lib/business-auth";
import { useUiT } from "@/lib/i18n/route-labels";
import { useLocaleStore } from "@/stores/locale-store";

type Step = "credentials" | "company";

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

  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState(emailFromInvite);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [companies, setCompanies] = useState<BusinessCompany[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [userLabel, setUserLabel] = useState<string | null>(null);

  async function finishWithCompany(companyId: string) {
    const ctx = await setBusinessCompanyContext(companyId);
    if (!ctx.ok) {
      setError(ctx.message);
      return;
    }
    if (prefersReducedMotion()) {
      router.replace(nextPath);
      router.refresh();
      return;
    }
    setLaunching(true);
    window.setTimeout(() => {
      requestEntryReveal();
      router.replace(nextPath);
      router.refresh();
    }, 1000);
  }

  async function afterLogin() {
    const cos = await listAssignedCompanies();
    if (!cos.ok) {
      setError(cos.message);
      return;
    }
    if (cos.data.length === 0) {
      setError(t("Aucune société assignée à ce compte."));
      return;
    }
    if (cos.data.length === 1) {
      await finishWithCompany(cos.data[0]!.id);
      return;
    }
    setCompanies(cos.data);
    setStep("company");
  }

  async function submitCredentials(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await loginBusiness({ email: email.trim(), password });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setUserLabel(
        `${res.data.user.displayName} · ${initialsFromName(res.data.user.displayName, res.data.user.email)}`,
      );
      await afterLogin();
    } finally {
      setBusy(false);
    }
  }

  async function pickCompany(companyId: string) {
    setBusy(true);
    setError(null);
    try {
      await finishWithCompany(companyId);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={fromSplash ? "a-auth-split a-auth-boot" : "a-auth-split"}>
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
        <ASkipLink href="#login" />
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
        <main id="login" className="a-auth-panel__inner">
        <p
          className="a-login-enter text-center text-[10px] font-medium uppercase tracking-[0.2em] text-a-fg-subtle"
          style={{ animationDelay: "2260ms" }}
        >
          {t("Espace métier")}
        </p>
        {step === "company" ? (
          <p
            className="a-login-enter mt-2 text-center text-[11px] leading-relaxed text-a-fg-subtle"
            style={{ animationDelay: "2320ms" }}
          >
            {t("Choisissez la société active")}
          </p>
        ) : null}

        {invitedOk && step === "credentials" ? (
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
          {step === "credentials" ? (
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

              <AButton type="submit" className="a-login-cta w-full" disabled={busy}>
                {busy ? t("Connexion…") : t("Se connecter")}
              </AButton>
            </form>
          ) : (
            <div className="space-y-3">
              {userLabel ? (
                <p className="text-[10px] text-a-fg-subtle">
                  {t("Connecté")} · {userLabel}
                </p>
              ) : null}
              <ul className="space-y-1">
                {companies.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void pickCompany(c.id)}
                      className="flex w-full flex-col rounded-[var(--a-radius-sm)] px-2.5 py-2 text-left transition-colors hover:bg-a-surface-3 disabled:opacity-50"
                    >
                      <span className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                        {c.legalName}
                      </span>
                      <span className="a-mono text-[10px] text-a-fg-subtle">
                        {c.code}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {error ? (
                <p
                  className="border-l border-a-danger px-3 py-1 text-[10px] leading-relaxed text-a-danger-fg"
                  role="alert"
                >
                  {error}
                </p>
              ) : null}
            </div>
          )}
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
          © 2026 AUTHORITY ERP · Haithem Hammami · Giorgio Golia · Ahmed Marzouk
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
                  "Pour toute question ou demande d'assistance, veuillez contacter l'éditeur d'AUTHORITY, Haithem Hammami, à l'adresse :",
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
      {launching ? <EntryLaunch /> : null}
    </div>
  );
}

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
  listAssignedCompanies,
  loginBusiness,
  safeBusinessNext,
  setBusinessCompanyContext,
} from "@/lib/business-auth";
import { useUiT } from "@/lib/i18n/route-labels";
import { useLocaleStore } from "@/stores/locale-store";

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

  const [email, setEmail] = useState(emailFromInvite);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function finishWithCompany(companyId: string) {
    const ctx = await setBusinessCompanyContext(companyId);
    if (!ctx.ok) {
      setError(ctx.message);
      return;
    }
    router.replace(nextPath);
    router.refresh();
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

  return (
    <div className="a-auth-split" data-constitution="">
      <section className="a-auth-brand" data-theme="dark" aria-hidden="true">
        <DotField fillParent instant />
        <div className="a-auth-brand__stage">
          <BrandReveal
            className="w-full"
            instant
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
              <span className="text-[length:var(--a-text-xs)] font-medium text-a-fg-subtle">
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
        <p className="text-center text-[length:var(--a-text-xs)] font-semibold text-a-fg-subtle">
          {t("Espace métier")}
        </p>
        {invitedOk ? (
          <p
            className="mt-4 w-full border-l border-a-success px-3 py-1.5 text-[length:var(--a-text-xs)] leading-relaxed text-a-success-fg"
            role="status"
          >
            {t("Compte activé. Connectez-vous avec le mot de passe choisi.")}
          </p>
        ) : null}

        <div className="mt-5 w-full">
          <form
            onSubmit={(e) => void submitCredentials(e)}
            className="a-login-form space-y-3"
          >
              <div className="a-login-card">
                <div className="a-login-field">
                  <label
                    htmlFor="biz-email"
                    className="text-[length:var(--a-text-xs)] font-semibold text-a-fg-subtle"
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
                    className="text-[length:var(--a-text-xs)] font-semibold text-a-fg-subtle"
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
                  className="border-l border-a-danger px-3 py-1 text-[length:var(--a-text-xs)] leading-relaxed text-a-danger-fg"
                  role="alert"
                >
                  {error}
                </p>
              ) : null}

              <AButton type="submit" className="a-login-cta w-full" disabled={busy}>
                {busy ? t("Connexion…") : t("Se connecter")}
              </AButton>
          </form>
        </div>

        <p className="a-auth-version mt-6">
          {version ? (
            <>
              <span className="a-auth-version__label">{t("Version")}</span>
              <span className="a-auth-version__num">v{version}</span>
            </>
          ) : null}
          <span className="a-auth-version__beta">beta</span>
        </p>

        <p className="mt-3 text-center text-[length:var(--a-text-xs)] text-a-fg-subtle">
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
    </div>
  );
}

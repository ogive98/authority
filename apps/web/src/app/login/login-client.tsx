"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Eye,
  EyeOff,
  Factory,
  PackageSearch,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  Truck,
  UserRound,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { AInput } from "@/components/a/a-input";
import { ASkipLink } from "@/components/a/a-skip-link";
import { CompanyBrandPlate } from "@/components/shell/company-brand-plate";
import {
  initialsFromName,
  listAssignedCompanies,
  loginBusiness,
  safeBusinessNext,
  setBusinessCompanyContext,
  type BusinessCompany,
} from "@/lib/business-auth";
import { useUiT } from "@/lib/i18n/route-labels";

const DEMO_CREDENTIALS = {
  email: "demo@authority.local",
  password: "DemoPass123!",
};

type Step = "credentials" | "company";

type ModuleCard = {
  name: string;
  icon: LucideIcon;
  features: string[];
};

const MODULES: ModuleCard[] = [
  {
    name: "Ventes",
    icon: ShoppingCart,
    features: ["Commandes", "Devis", "Retours", "Inbox WhatsApp"],
  },
  {
    name: "Contacts",
    icon: Users,
    features: ["Clients", "Fournisseurs", "Zones & crédit"],
  },
  {
    name: "Achats",
    icon: PackageSearch,
    features: ["Commandes fournisseurs", "Réceptions", "Coûts"],
  },
  {
    name: "Livraison & Flotte",
    icon: Truck,
    features: ["Tournées", "Véhicules", "Planning", "Cartes carburant"],
  },
  {
    name: "Finance",
    icon: Wallet,
    features: ["Factures", "Créances", "Encaissements", "Banque"],
  },
  {
    name: "Comptabilité",
    icon: BookOpen,
    features: ["Grand livre", "Écritures", "Balance", "Périodes"],
  },
  {
    name: "Production & Stock",
    icon: Factory,
    features: ["Ordres de fabrication", "Fiches digitales", "Lots", "Salubrité"],
  },
  {
    name: "RH & Paie",
    icon: UserRound,
    features: ["Employés", "Bulletins", "Pointage", "IRPP"],
  },
  {
    name: "Qualité & HACCP",
    icon: ShieldCheck,
    features: ["HACCP", "Traçabilité", "Documents"],
  },
  {
    name: "Réparation",
    icon: Wrench,
    features: ["Diagnostics", "Interventions", "Maintenance"],
  },
  {
    name: "Analytics",
    icon: BarChart3,
    features: ["Synthèse live", "Tableaux de bord", "Exports"],
  },
  {
    name: "Administration",
    icon: Settings2,
    features: ["Utilisateurs", "Rôles & audit", "Licences", "Sauvegardes"],
  },
];

const PORTALS = ["Portail client", "Portail employé", "Authority X", "Desktop"];

function AuthorityMonogram({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 56 56"
      role="img"
      aria-label="AUTHORITY"
    >
      <rect
        x="1"
        y="1"
        width="54"
        height="54"
        rx="13"
        fill="var(--a-surface-2)"
        stroke="var(--a-border-strong)"
        strokeWidth="1"
      />
      <path
        d="M16 38.5 L28 16.5 L40 38.5"
        fill="none"
        stroke="var(--a-fg)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M21.5 31.5 H34.5"
        fill="none"
        stroke="var(--a-accent)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function BusinessLoginPage() {
  const router = useRouter();
  const search = useSearchParams();
  const { t } = useUiT();
  const nextPath = useMemo(
    () => safeBusinessNext(search.get("next")),
    [search],
  );
  const invitedOk = search.get("invited") === "1";
  const emailFromInvite = search.get("email")?.trim() ?? "";

  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState(emailFromInvite);
  const [showDemo, setShowDemo] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [companies, setCompanies] = useState<BusinessCompany[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [userLabel, setUserLabel] = useState<string | null>(null);

  useEffect(() => {
    const localHost =
      window.location.hostname === "127.0.0.1" ||
      window.location.hostname === "localhost";
    setShowDemo(process.env.NODE_ENV === "development" || localHost);
  }, []);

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
      const res = await loginBusiness({ email, password });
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
    <div className="min-h-screen bg-a-surface-1 text-a-fg">
      <ASkipLink href="#login" />
      <div className="mx-auto grid min-h-screen w-full max-w-6xl items-center gap-10 px-[var(--a-space-6)] py-10 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:gap-16">
        <main
          id="login"
          className="flex w-full max-w-sm flex-col items-center space-y-[var(--a-space-5)] lg:mx-0"
        >
          <CompanyBrandPlate variant="hero" href="/login" />
          <p className="text-center text-[11px] font-medium uppercase tracking-[0.08em] text-a-fg-subtle">
            {t("Espace métier")}
          </p>
          <p className="text-center text-[length:var(--a-text-sm)] text-a-fg-muted">
            {step === "credentials"
              ? t("Connexion sécurisée · modules selon société")
              : t("Choisissez la société active")}
          </p>

          {invitedOk && step === "credentials" ? (
            <p
              className="w-full rounded-[10px] bg-a-success-soft px-3 py-2 text-center text-[length:var(--a-text-sm)] text-a-success-fg"
              role="status"
            >
              {t("Compte activé. Connectez-vous avec le mot de passe choisi.")}
            </p>
          ) : null}

          {step === "credentials" ? (
            <form
              onSubmit={(e) => void submitCredentials(e)}
              className="w-full space-y-4 rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 p-[var(--a-space-5)]"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="biz-email"
                  className="text-[length:var(--a-text-sm)] font-medium"
                >
                  {t("E-mail")}
                </label>
                <AInput
                  id="biz-email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(ev) => setEmail(ev.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="biz-password"
                  className="text-[length:var(--a-text-sm)] font-medium"
                >
                  {t("Mot de passe")}
                </label>
                <div className="relative">
                  <AInput
                    id="biz-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    className="pr-10"
                    value={password}
                    onChange={(ev) => setPassword(ev.target.value)}
                    required
                    minLength={8}
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-a-fg-muted hover:text-a-fg"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword
                        ? t("Masquer le mot de passe")
                        : t("Afficher le mot de passe")
                    }
                    aria-pressed={showPassword}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              {error ? (
                <p
                  className="rounded-[10px] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg"
                  role="alert"
                >
                  {error}
                </p>
              ) : null}

              <AButton type="submit" className="w-full" disabled={busy}>
                {busy ? t("Connexion…") : t("Se connecter")}
              </AButton>
            </form>
          ) : (
            <div className="w-full space-y-3 rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 p-[var(--a-space-5)]">
              {userLabel ? (
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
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
                      className="flex w-full flex-col rounded-[10px] px-3 py-2.5 text-left transition-colors hover:bg-a-surface-3 disabled:opacity-50"
                    >
                      <span className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                        {c.legalName}
                      </span>
                      <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        {c.code}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {error ? (
                <p
                  className="rounded-[10px] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg"
                  role="alert"
                >
                  {error}
                </p>
              ) : null}
            </div>
          )}

          {showDemo && step === "credentials" && !invitedOk ? (
            <div className="w-full rounded-[10px] border border-a-border-subtle bg-a-surface-2 px-3 py-2.5 text-center text-[length:var(--a-text-xs)] text-a-fg-muted">
              <p className="font-medium text-a-fg">{t("Accès de démonstration")}</p>
              <p className="mt-1 a-mono">
                {DEMO_CREDENTIALS.email} · {DEMO_CREDENTIALS.password}
              </p>
              <p className="mt-1 text-[10px] text-a-fg-subtle">
                {t("Compte créé à l’installation locale")}
              </p>
            </div>
          ) : null}

          <p className="text-center text-[11px] leading-relaxed text-a-fg-subtle lg:hidden">
            {t("12 modules · 40+ fonctionnalités · base de données embarquée")}
          </p>
        </main>

        <aside className="hidden flex-col gap-6 lg:flex" aria-label={t("Modules AUTHORITY")}>
          <header className="space-y-3">
            <div className="flex items-center gap-3">
              <AuthorityMonogram className="h-9 w-9 shrink-0" />
              <div className="leading-tight">
                <p className="text-[15px] font-semibold tracking-[-0.02em] text-a-fg">
                  AUTHORITY<sup className="ml-0.5 align-super text-[8px] font-medium text-a-fg-subtle">®</sup>
                </p>
                <p className="text-[11px] text-a-fg-subtle">
                  Powered by Haithem Hammami
                </p>
              </div>
            </div>
            <h2 className="text-[19px] font-semibold leading-snug tracking-[-0.03em] text-a-fg">
              {t("Une plateforme. Tous vos métiers.")}
            </h2>
            <p className="max-w-lg text-[length:var(--a-text-sm)] leading-relaxed text-a-fg-muted">
              {t(
                "Ventes, achats, finance, comptabilité, production, RH, flotte et pilotage réunis dans une seule application desktop autonome.",
              )}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {PORTALS.map((portal) => (
                <span
                  key={portal}
                  className="rounded-[var(--a-radius-pill)] border border-a-border-subtle px-2.5 py-1 text-[11px] text-a-fg-muted"
                >
                  {portal}
                </span>
              ))}
            </div>
          </header>

          <ul className="grid grid-cols-2 gap-2.5">
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <li
                  key={mod.name}
                  className="rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 px-3.5 py-3"
                >
                  <div className="flex items-center gap-2">
                    <Icon
                      className="h-3.5 w-3.5 shrink-0 text-a-fg-muted"
                      aria-hidden
                    />
                    <span className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                      {t(mod.name)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-a-fg-subtle">
                    {mod.features.map((feature) => t(feature)).join(" · ")}
                  </p>
                </li>
              );
            })}
          </ul>

          <footer className="flex items-center justify-between border-t border-a-border-subtle pt-4 text-[11px] text-a-fg-subtle">
            <span>© 2026 AUTHORITY ERP</span>
            <span>{t("Base de données embarquée · Fonctionne hors ligne")}</span>
          </footer>
        </aside>
      </div>
    </div>
  );
}

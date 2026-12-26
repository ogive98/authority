import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CompanyBrandPlate } from "@/components/shell/company-brand-plate";

const PORTALS = [
  {
    href: "/employee-portal/",
    title: "Portail employés",
    description:
      "Préparation, congés, bulletins et documents RH — réservé au personnel.",
  },
  {
    href: "/portal/",
    title: "Portail clients",
    description:
      "Commandes, livraisons, factures, déclarations de paiement et réclamations.",
  },
] as const;

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-a-surface-1 px-[var(--a-space-6)] py-[var(--a-space-6)] text-a-fg">
      <main className="flex w-full max-w-sm flex-col items-center space-y-[var(--a-space-5)]">
        <CompanyBrandPlate variant="hero" href="/" />
        <p className="text-center text-[length:var(--a-text-xs)] font-medium text-a-fg-subtle">
          AUTHORITY Portal
        </p>
        <p className="text-center text-[length:var(--a-text-sm)] text-a-fg-muted">
          Espaces employés et clients · installables sur téléphone
        </p>

        <div className="w-full space-y-2">
          {PORTALS.map((portal) => (
            <Link
              key={portal.href}
              href={portal.href}
              className="block space-y-1.5 rounded-[var(--a-radius-md)] bg-a-surface-2 p-[var(--a-space-4)] transition-colors hover:bg-a-surface-3"
            >
              <p className="text-[length:var(--a-text-sm)] font-medium">
                {portal.title}
              </p>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {portal.description}
              </p>
              <p className="inline-flex items-center gap-1 text-[length:var(--a-text-xs)] text-[color:var(--link)]">
                Ouvrir
                <ArrowRight size={14} aria-hidden="true" />
              </p>
            </Link>
          ))}
        </div>

        <div className="w-full rounded-[var(--a-radius-md)] bg-a-surface-2 px-3 py-2.5 text-center text-[length:var(--a-text-xs)] text-a-fg-muted">
          <p className="font-medium text-a-fg">Installer sur Android</p>
          <p className="mt-1">
            Ouvrez le portail dans Chrome, menu ⋮ → « Installer
            l&apos;application » pour un raccourci plein écran.
          </p>
        </div>
      </main>
    </div>
  );
}

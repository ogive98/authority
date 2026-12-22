"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AButton, ADevPage } from "@/components/a";

const PAGES = [
  {
    href: "/dev/tokens",
    kicker: "Fondations",
    title: "Tokens, verre, typographie, icônes",
    description:
      "Tokens Graphite clair/sombre, surfaces Premium Glass, spécimen Geist / Geist Mono, échelle d’icônes Lucide.",
  },
  {
    href: "/dev/primitives",
    kicker: "UI-02 · Primitives",
    title: "Composants du kit canonique",
    description:
      "AButton (variantes, tailles, occupé), AInput, AField, ADecimalField, ABadge (tons, icônes), AKpiCard, ATabs, APagination, ASoftTable, ASwitch, bannières, moteur de fenêtres.",
  },
  {
    href: "/dev/charts",
    kicker: "Lot 7 · Graphiques",
    title: "Graphiques & visualisations",
    description:
      "TrendChart, MultiTrendChart, BarList, ColumnChart, DonutChart, GaugeChart, CircularKpi, RadarChart, ComparativeBars, Sparkline, HeatmapChart — palette par rôle, états, tableau masqué, clavier.",
  },
  {
    href: "/dev/forms",
    kicker: "UI-07 · Forms + overlays",
    title: "Formulaires & confirmations",
    description: "Wording stock / argent, Idempotency-Key, drawer fiche.",
  },
  {
    href: "/dev/datatable",
    kicker: "UI-06 · DataTable",
    title: "Lots (1000 mock)",
    description: "Pagination par curseur, filtres, colonnes, bulk, vues sauvegardées locales.",
  },
  {
    href: "/dev/states",
    kicker: "UI-05 · States",
    title: "États UI",
    description: "Bannières, skeleton, vide, erreur, interdit (403), filigrane DEMO.",
  },
  {
    href: "/dev/palette",
    kicker: "UI-08 · Command palette",
    title: "Palette + recherche",
    description: "Ctrl+K, ↑↓, Entrée, Échap — commandes visibles / masquées par permission.",
  },
  {
    href: "/dev/notifications",
    kicker: "UI-09 · Notifications",
    title: "Centre d’activité + SSE",
    description: "Flux temps réel, bannière « Flux temps réel coupé ».",
  },
  {
    href: "/dev/print",
    kicker: "UI-12 · Print",
    title: "Impression document",
    description: "PrintButton → job file print, aperçu et suivi du job.",
  },
  {
    href: "/dev/registry",
    kicker: "UI-04 · Registry",
    title: "/api/v1/me/registry",
    description: "Flags et modules de navigation renvoyés par le registre.",
  },
  {
    href: "/dev/a11y",
    kicker: "UI-13 · a11y",
    title: "Accessibilité",
    description: "Skip link, piège de focus, contraste AA, clavier.",
  },
  {
    href: "/dev/dashboard",
    kicker: "UI-10 · WidgetHost",
    title: "Dashboard + isolation",
    description: "Un widget cassé n’abat pas la page, chargement paresseux viewport, réordonnancement.",
  },
  {
    href: "/dev/layout-gate",
    kicker: "L0 · Layout D225",
    title: "Layout primitives",
    description: "Liste / détail / formulaire / workflow — pas de second design system.",
  },
  {
    href: "/dev/field-acl",
    kicker: "UI-11 · Role-based chrome",
    title: "Field ACL",
    description: "L’UI masque, le serveur refuse — densité des tables et champs protégés.",
  },
] as const;

export default function DevGalleryPage() {
  return (
    <ADevPage
      kicker="Galerie · Lots 6–7"
      title="Galerie de composants AUTHORITY"
      description="14 pages de référence, une famille par page — preuve visuelle clair/sombre, FR/IT. Toute évolution d’un composant partagé passe par ici."
      mainClassName="mx-auto max-w-5xl px-[var(--a-space-6)] py-[var(--a-space-7)]"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PAGES.map((p) => (
          <article
            key={p.href}
            className="a-card flex min-w-0 flex-col gap-2 rounded-[var(--a-radius-md)] p-[var(--a-space-5)]"
          >
            <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
              {p.kicker}
            </p>
            <h2 className="text-[length:var(--a-text-lg)] font-medium text-a-fg">
              {p.title}
            </h2>
            <p className="flex-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
              {p.description}
            </p>
            <div className="pt-1">
              <AButton asChild variant="secondary" size="sm">
                <Link href={p.href}>
                  Ouvrir
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </AButton>
            </div>
          </article>
        ))}
      </div>
    </ADevPage>
  );
}

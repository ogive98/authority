"use client";

import type { ReactNode } from "react";
import { ADevPage } from "@/components/a/a-dev-page";
import { AKpiCard } from "@/components/a/a-kpi-card";
import {
  BarList,
  CircularKpi,
  ColumnChart,
  ComparativeBars,
  DonutChart,
  GaugeChart,
  HeatmapChart,
  MultiTrendChart,
  RadarChart,
  Sparkline,
  TrendChart,
  type ChartPoint,
  type HeatCell,
} from "@/components/analytics/charts";
import { intlLocale } from "@/lib/i18n/format";
import { useUiT } from "@/lib/i18n/route-labels";

const MONTHS = [
  "Jan",
  "Fév",
  "Mar",
  "Avr",
  "Mai",
  "Juin",
  "Juil",
  "Août",
  "Sep",
  "Oct",
  "Nov",
  "Déc",
];

const TREND_POINTS: ChartPoint[] = MONTHS.map((label, index) => ({
  label,
  value: [42, 48, 45, 61, 58, 72, 69, 84, 78, 92, 88, 104][index],
}));

const COLUMN_CONTRAST: ChartPoint[] = MONTHS.map((label, index) => ({
  label,
  value: [30, 38, 35, 44, 41, 52, 49, 58, 55, 66, 62, 74][index],
}));

const COLUMN_TONES: ChartPoint[] = [
  { label: "Stock", value: 72, tone: "accent" },
  { label: "Alerte", value: 48, tone: "warning" },
  { label: "Rupture", value: 18, tone: "danger" },
  { label: "Encours", value: 55, tone: "info" },
  { label: "Échéance", value: 33, tone: "signal" },
];

const HEATMAP_DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

const HEATMAP_CELLS: HeatCell[] = HEATMAP_DAYS.flatMap((_, day) =>
  Array.from({ length: 24 }, (_, hour) => {
    const raw = (day + 1) * 7 + hour * 5;
    const peak = hour >= 8 && hour <= 17 ? 1 : 0;
    const count = raw % 6 === 0 ? 0 : (raw % 9) + peak * 3;
    return { weekday: day + 1, hour, count };
  }),
);

function Section({
  title,
  description,
  children,
  probe,
}: {
  title: string;
  description: string;
  children: ReactNode;
  probe?: string;
}) {
  return (
    <section
      className="a-underlay min-w-0 space-y-4 overflow-hidden rounded-[var(--a-radius-md)] p-[var(--a-space-5)]"
      data-chart-section={probe}
    >
      <div className="space-y-1">
        <h2 className="text-[length:var(--a-text-lg)] font-medium text-a-fg">
          {title}
        </h2>
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          {description}
        </p>
      </div>
      {children}
    </section>
  );
}

export default function DevChartsPage() {
  const { locale } = useUiT();
  const localeTag = intlLocale(locale);
  const nf = (value: number) => value.toLocaleString(localeTag);
  const money = (value: number) =>
    `${value.toLocaleString(localeTag, { maximumFractionDigits: 1 })} TND`;

  return (
    <ADevPage
      kicker="Lot 7 · Graphiques"
      title="Graphiques & visualisations"
      description="Contrat unique : palette par rôle (lime → bleu → graphite), conteneur borné, états vide/erreur/indisponible, tableau de données masqué, clavier."
      mainClassName="mx-auto max-w-5xl min-w-0 space-y-[var(--a-space-7)] px-[var(--a-space-6)] py-[var(--a-space-7)]"
    >
      <Section
        title="KPI + delta"
        description="Valeur tabulaire, delta sémantique, états masqué et indisponible."
        probe="kpi"
      >
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <AKpiCard label="Chiffre d’affaires" value="128 400 TND" delta="+14,6 %" deltaTone="success" />
          <AKpiCard label="Marge brute" value="26 100 TND" delta="−9,4 %" deltaTone="warning" />
          <AKpiCard label="Masse salariale" value="••••" masked />
          <AKpiCard label="Trésorerie bancaire" value="—" unavailable />
        </div>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <AKpiCard variant="hero" label="Trésorerie consolidée" value="412 850 TND" delta="+3,2 %" deltaTone="success" />
          <AKpiCard variant="hero" label="Carnet de commandes" value="86 200 TND" />
        </div>
      </Section>

      <Section
        title="Ligne / aire — TrendChart"
        description="Série unique en bleu, ligne d’objectif pointillée, zones pointe/creux, curseur clavier (flèches, Échap) et info-bulle bornée au conteneur."
        probe="trend"
      >
        <TrendChart
          points={TREND_POINTS}
          formatValue={(value) => `${nf(value)} k`}
          ariaLabel="Évolution mensuelle des commandes"
          reference={{ value: 70, label: "Objectif 70" }}
          zones={[
            { kind: "peak", fromIndex: 9, toIndex: 11, label: "Pointe" },
            { kind: "trough", fromIndex: 2, toIndex: 3, label: "Creux" },
          ]}
          detail={(index) => [
            { label: "Commandes", value: `${nf(TREND_POINTS[index].value * 12)}` },
            { label: "Panier moyen", value: `${nf(340 + index * 12)} TND` },
          ]}
        />
      </Section>

      <Section
        title="Multi-séries — MultiTrendChart"
        description="Palette par rôle : 1re série lime, 2e bleu, suivantes en nuances graphite (jamais plus de 2 accents colorés). Légende textuelle + tableau masqué."
        probe="multi-trend"
      >
        <MultiTrendChart
          labels={["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"]}
          series={[
            { id: "sales", label: "Ventes", values: [120, 135, 128, 150, 162, 158, 171, 180] },
            { id: "deliveries", label: "Livraisons", values: [90, 95, 102, 99, 110, 118, 114, 125] },
            { id: "fuel", label: "Carburant", values: [60, 64, 62, 70, 68, 74, 77, 80] },
          ]}
          formatValue={(value) => nf(value)}
          ariaLabel="Croisement ventes, livraisons et carburant par semaine"
        />
      </Section>

      <div className="grid min-w-0 gap-[var(--a-space-7)] lg:grid-cols-2">
        <Section
          title="Barres horizontales — BarList"
          description="Libellés tronqués, piste pleine, valeur tabulaire à droite."
          probe="bar-list"
        >
          <BarList
            ariaLabel="Unités vendues par famille"
            items={[
              { label: "Acier", value: 420 },
              { label: "Béton", value: 310 },
              { label: "Bois", value: 180 },
              { label: "Verre", value: 95 },
              { label: "Divers", value: 40 },
            ]}
            formatValue={(value) => `${nf(value)} u`}
          />
        </Section>

        <Section
          title="Sparkline"
          description="Micro-tendance bleue ; valeurs absentes → « — », jamais de chiffre inventé."
          probe="sparkline"
        >
          <div className="flex flex-wrap items-center gap-6">
            <Sparkline
              values={[4, 6, 5, 8, 7, 9, 11]}
              ariaLabel="Tendance des commandes sur 7 jours"
            />
            <Sparkline
              values={[12, 10, 11, 9, 8, 8, 7]}
              ariaLabel="Tendance des annulations sur 7 jours"
            />
            <Sparkline values={[]} ariaLabel="Tendance indisponible" />
          </div>
        </Section>
      </div>

      <Section
        title="Colonnes — ColumnChart"
        description="Colonnes en dents de scie (bleu clair/foncé) ou tons sémantiques, curseur clavier et info-bulle bornée."
        probe="columns"
      >
        <ColumnChart
          points={COLUMN_CONTRAST}
          formatValue={(value) => `${nf(value)} u`}
          ariaLabel="Volumes mensuels en dents de scie"
          contrast
        />
        <ColumnChart
          points={COLUMN_TONES}
          formatValue={(value) => `${nf(value)} u`}
          ariaLabel="Niveaux de stock par statut, encours et échéance"
          height={132}
        />
      </Section>

      <div className="grid min-w-0 gap-[var(--a-space-7)] lg:grid-cols-2">
        <Section
          title="Donut — DonutChart"
          description="Palette par rôle (lime, bleu, graphite), légende texte + valeurs."
          probe="donut"
        >
          <DonutChart
            ariaLabel="Répartition des ventes par canal"
            centerLabel="100 %"
            items={[
              { label: "Ventes comptoir", value: 52 },
              { label: "Livraison", value: 28 },
              { label: "Export", value: 14 },
              { label: "Autre", value: 6 },
            ]}
            formatValue={(value) => `${nf(value)} %`}
          />
        </Section>

        <Section
          title="Jauges — GaugeChart"
          description="Demi-anneau 0–100 à ton unique ; valeur absente → « — » sans arc."
          probe="gauge"
        >
          <div className="flex flex-wrap items-start justify-around gap-4">
            <GaugeChart
              value={72}
              label="Occupation flotte"
              tone="success"
              size={150}
              ariaLabel="Taux d’occupation de la flotte"
              formatValue={(value) => `${Math.round(value)} %`}
            />
            <GaugeChart
              value={91}
              label="Charge atelier"
              tone="danger"
              size={150}
              ariaLabel="Taux de charge de l’atelier"
              formatValue={(value) => `${Math.round(value)} %`}
            />
            <GaugeChart
              value={null}
              label="Sans mesure"
              size={150}
              ariaLabel="Indicateur sans mesure"
            />
          </div>
        </Section>
      </div>

      <Section
        title="Anneaux — CircularKpi"
        description="Anneau radial complet ; null rend un anneau vide avec « — » ; valeur longue réduite pour rester dans l’anneau."
        probe="circular-kpi"
      >
        <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <CircularKpi
            label="Taux de service"
            display="96,4 %"
            value={96.4}
            hint="commandes livrées à l’heure"
            tone="success"
            ariaLabel="Taux de service : 96,4 %"
          />
          <CircularKpi
            label="Marge nette"
            display="12,8 %"
            value={12.8}
            hint="résultat net / revenus"
            tone="accent"
            ariaLabel="Marge nette : 12,8 %"
          />
          <CircularKpi
            label="Créances échues"
            display="21 %"
            value={21}
            hint="part des créances"
            tone="warning"
            ariaLabel="Créances échues : 21 %"
          />
          <CircularKpi
            label="Solde TVA"
            display="12 480,500 TND"
            value={null}
            hint="à payer"
            ariaLabel="Solde de TVA de la période"
          />
          <CircularKpi
            label="Sans mesure"
            display="—"
            value={null}
            hint="—"
            ariaLabel="Indicateur sans mesure"
          />
        </div>
      </Section>

      <div className="grid min-w-0 gap-[var(--a-space-7)] lg:grid-cols-2">
        <Section
          title="Radar — RadarChart"
          description="Deux séries : période actuelle en lime, période précédente en bleu ; axes à échelle propre, libellés tronqués."
          probe="radar"
        >
          <RadarChart
            ariaLabel="Profil multi-indicateurs : période actuelle comparée à la période précédente"
            axes={[
              { label: "Production" },
              { label: "Qualité" },
              { label: "Délais" },
              { label: "Coûts" },
              { label: "Sécurité" },
            ]}
            series={[
              { id: "current", label: "Période actuelle", values: [82, 74, 68, 60, 90] },
              { id: "previous", label: "Période précédente", values: [70, 68, 72, 64, 84] },
            ]}
            formatValue={(value) => nf(value)}
          />
        </Section>

        <Section
          title="Comparées — ComparativeBars"
          description="Période actuelle (lime) vs référence (graphite) ; écart % formaté selon la locale et lié en aria-label."
          probe="comparative"
        >
          <ComparativeBars
            ariaLabel="Écarts à la période précédente"
            items={[
              { label: "Chiffre d’affaires", current: 128400, reference: 112000, format: money },
              { label: "Marge brute", current: 26100, reference: 28800, format: money },
              {
                label: "Créances échues",
                current: 4200,
                reference: 6100,
                format: money,
                invert: true,
                hint: "Baisse = amélioration",
              },
            ]}
          />
        </Section>
      </div>

      <Section
        title="Carte de chaleur — HeatmapChart"
        description="Semaine × heures en grille fluide, sans défilement interne ; intensité en lime uniquement."
        probe="heatmap"
      >
        <HeatmapChart
          ariaLabel="Intensité des livraisons par jour et heure"
          weekdayLabels={HEATMAP_DAYS}
          cells={HEATMAP_CELLS}
        />
      </Section>

      <Section
        title="États — loading / empty / error / unavailable"
        description="Squelette à hauteur réservée, message vide, erreur (role=alert), indisponible — aucun chiffre inventé."
        probe="states"
      >
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0 space-y-2">
            <p className="text-[length:var(--a-text-xs)] font-medium text-a-fg-muted">
              Chargement
            </p>
            <ColumnChart
              points={[]}
              state="loading"
              height={120}
              ariaLabel="Chargement des volumes"
              formatValue={(value) => nf(value)}
            />
          </div>
          <div className="min-w-0 space-y-2">
            <p className="text-[length:var(--a-text-xs)] font-medium text-a-fg-muted">
              Vide
            </p>
            <ColumnChart
              points={[]}
              state="empty"
              height={120}
              ariaLabel="Volumes sur la période"
              formatValue={(value) => nf(value)}
              emptyLabel="Aucune donnée sur la période"
            />
          </div>
          <div className="min-w-0 space-y-2">
            <p className="text-[length:var(--a-text-xs)] font-medium text-a-fg-muted">
              Erreur
            </p>
            <TrendChart
              points={[]}
              state="error"
              height={120}
              ariaLabel="Évolution du chiffre d’affaires"
              formatValue={(value) => nf(value)}
              errorLabel="Erreur de chargement des données"
            />
          </div>
          <div className="min-w-0 space-y-2">
            <p className="text-[length:var(--a-text-xs)] font-medium text-a-fg-muted">
              Indisponible
            </p>
            <DonutChart
              items={[]}
              state="unavailable"
              ariaLabel="Répartition des ventes"
              formatValue={(value) => nf(value)}
              unavailableLabel="Données indisponibles"
            />
          </div>
        </div>
      </Section>
    </ADevPage>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  BarChart3,
  ClipboardList,
  Gauge,
  Package,
  Users,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ASkeleton } from "@/components/a";
import {
  BarList,
  DonutChart,
  Sparkline,
  TrendChart,
} from "@/components/analytics/charts";
import {
  fetchDeliveryStats,
  fetchFinanceStats,
  fetchFuelStats,
  fetchInventoryStats,
  fetchProcurementStats,
  fetchSalesStats,
} from "@/lib/analytics";
import { deltaLabel, deltaTone, formatBucket } from "@/lib/analytics-format";
import {
  buildDemoInsight,
  formatInsightValue,
  insightIsFilled,
  type InsightMetric,
  type InsightUnit,
  type ModuleInsightView,
} from "@/lib/module-insights";
import { useHydratedLocale } from "@/stores/locale-store";
import { useUiT } from "@/lib/i18n/route-labels";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { cn } from "@/lib/utils";

type LoadState =
  { kind: "loading" } | { kind: "ready"; view: ModuleInsightView };

const TONE_CLASS = {
  success: "text-a-success",
  warning: "text-a-warning",
  danger: "text-a-danger",
  neutral: "text-a-fg-muted",
} as const;

const DELIVERY_STATUS_LABELS: Record<string, string> = {
  DELIVERED: "Livrées",
  OUT: "En route",
  ASSIGNED: "Assignées",
  READY: "Prêtes",
  FAILED: "Échouées",
  CANCELLED: "Annulées",
  DRAFT: "Brouillon",
};

const AGING_LABELS: Record<string, string> = {
  notDue: "Non échu",
  d1_30: "1–30 j",
  d31_60: "31–60 j",
  d61_90: "61–90 j",
  d90plus: "60+ j",
};

function metricIcon(label: string): LucideIcon {
  const value = label.toLowerCase();
  if (
    /retard|rupture|échec|alerte|écart|bloqué|absence|seuil|conformité|anomalie|erreur|en cours|atelier|avance/.test(
      value,
    )
  ) {
    return AlertTriangle;
  }
  if (
    /taux|ponctualité|rendement|marge|couverture|délai|mttr|consommation|kilométrage|fraîcheur|latence/.test(
      value,
    )
  ) {
    return Gauge;
  }
  if (/client|fournisseur|effectif|utilisateur|présent|acteur/.test(value)) {
    return Users;
  }
  if (/stock|lot|réservé|unité|composant|document/.test(value)) {
    return Package;
  }
  if (
    /command|of |tournée|livrais|expédi|bulletin|écriture|contrôle|relevé|réparation|intervention|sauvegarde|étiquette|message|installation|nomenclature|calcul/.test(
      value,
    )
  ) {
    return ClipboardList;
  }
  if (
    /ca |chiffre|montant|encours|recouvr|achat|masse|salaire|coût|prix|tva|solde|décaiss|encaiss|carburant/.test(
      value,
    )
  ) {
    return Banknote;
  }
  if (/panier|catalogue|produit/.test(value)) {
    return Activity;
  }
  return Wallet;
}

function rangeLabel(range: { from: string; to: string } | undefined): string {
  if (!range) return "30 derniers jours";
  const from = new Date(`${range.from}T00:00:00Z`).getTime();
  const to = new Date(`${range.to}T00:00:00Z`).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
    return "30 derniers jours";
  }
  const days = Math.max(1, Math.round((to - from) / 86_400_000));
  return `${days} derniers jours`;
}

function metric(
  label: string,
  value: number,
  unit: InsightUnit,
  locale: string,
  spark?: number[],
): InsightMetric {
  const base: InsightMetric = {
    label,
    value: formatInsightValue(value, unit, locale),
    ...(spark && spark.length > 1 ? { spark } : {}),
  };
  if (spark && spark.length > 1) {
    const previous = spark[0] ?? 0;
    const current = spark[spark.length - 1] ?? 0;
    const label30 = deltaLabel(current, previous, locale);
    if (label30) {
      base.delta = label30;
      base.deltaTone = deltaTone(current, previous);
    }
  }
  return base;
}

function relativeView(
  moduleKey: string,
  title: string,
  href: string,
  periodLabel: string,
): Pick<
  ModuleInsightView,
  "moduleKey" | "title" | "href" | "demo" | "periodLabel"
> {
  return { moduleKey, title, href, demo: false, periodLabel };
}

async function loadLiveInsight(
  moduleKey: string,
  locale: string,
): Promise<ModuleInsightView | null> {
  try {
    if (moduleKey === "sales") {
      const res = await fetchSalesStats({});
      if (!res.ok || !res.data.available) return null;
      const data = res.data;
      const points = data.series.map((point) => ({
        label: formatBucket(point.bucket, data.range.granularity, locale),
        value: point.revenueTnd,
      }));
      const revenue = points.map((point) => point.value);
      return {
        ...relativeView("sales", "Ventes", "/sales", rangeLabel(data.range)),
        metrics: [
          metric("CA HT", data.kpis.revenueTnd, "money", locale, revenue),
          metric("Commandes", data.kpis.orders, "int", locale),
          metric("Panier moyen", data.kpis.avgBasketTnd, "money", locale),
          metric("Clients servis", data.kpis.customers, "int", locale),
        ],
        trend: { title: "Chiffre d’affaires", unit: "money", points },
        breakdown: {
          title: "Top produits",
          kind: "donut",
          unit: "money",
          items: data.topProducts.slice(0, 4).map((row) => ({
            label: row.name ?? row.sku ?? "—",
            value: row.revenueTnd,
          })),
        },
      };
    }

    if (moduleKey === "fleet") {
      const res = await fetchFuelStats({});
      if (!res.ok || !res.data.available) return null;
      const data = res.data;
      const points = data.series.map((point) => ({
        label: formatBucket(point.bucket, data.range.granularity, locale),
        value: point.amountTnd,
      }));
      const amounts = points.map((point) => point.value);
      return {
        ...relativeView("fleet", "Flotte", "/fleet", rangeLabel(data.range)),
        metrics: [
          metric("Carburant", data.kpis.amountTnd, "money", locale, amounts),
          metric("Kilométrage", data.kpis.distanceKm, "km", locale),
          metric("Litres consommés", data.kpis.liters, "liters", locale),
          {
            label: "Consommation",
            value:
              data.kpis.consumptionL100 == null
                ? "—"
                : formatInsightValue(data.kpis.consumptionL100, "l100", locale),
          },
        ],
        trend: { title: "Carburant", unit: "money", points },
        breakdown: {
          title: "Litres par véhicule",
          kind: "bars",
          unit: "liters",
          items: data.byVehicle.slice(0, 4).map((row) => ({
            label: row.plate ?? row.code ?? "—",
            value: row.liters,
          })),
        },
      };
    }

    if (moduleKey === "finance") {
      const res = await fetchFinanceStats({});
      if (!res.ok || !res.data.available) return null;
      const data = res.data;
      const points = data.series.map((point) => ({
        label: formatBucket(point.bucket, data.range.granularity, locale),
        value: point.collectedTnd,
      }));
      const collected = points.map((point) => point.value);
      return {
        ...relativeView(
          "finance",
          "Finance",
          "/finance",
          rangeLabel(data.range),
        ),
        metrics: [
          metric("Encours ouvert", data.kpis.outstandingTnd, "money", locale),
          metric(
            "Recouvré",
            data.kpis.collectedTnd,
            "money",
            locale,
            collected,
          ),
          metric("Factures en retard", data.kpis.overdueCount, "int", locale),
          {
            label: "Taux d’allocation",
            value:
              data.kpis.allocationRate == null
                ? "—"
                : formatInsightValue(data.kpis.allocationRate, "pct", locale),
          },
        ],
        trend: { title: "Encaissements", unit: "money", points },
        breakdown: {
          title: "Balance âgée",
          kind: "bars",
          unit: "money",
          items: data.aging.map((row) => ({
            label: AGING_LABELS[row.key] ?? row.key,
            value: row.amountTnd,
          })),
        },
      };
    }

    if (moduleKey === "inventory") {
      const res = await fetchInventoryStats({});
      if (!res.ok || !res.data.available) return null;
      const data = res.data;
      const points = data.series.map((point) => ({
        label: formatBucket(point.bucket, data.range.granularity, locale),
        value: point.issuesQty,
      }));
      const issues = points.map((point) => point.value);
      return {
        ...relativeView(
          "inventory",
          "Stock",
          "/inventory",
          rangeLabel(data.range),
        ),
        metrics: [
          metric(
            "Stock disponible",
            data.kpis.availableQty,
            "int",
            locale,
            issues,
          ),
          metric("Réservé", data.kpis.reservedQty, "int", locale),
          metric("Lots ouverts", data.kpis.openLots, "int", locale),
          {
            label: "Couverture",
            value:
              data.kpis.coverageDays == null
                ? "—"
                : formatInsightValue(data.kpis.coverageDays, "days", locale),
          },
        ],
        trend: { title: "Sorties de stock", unit: "int", points },
        breakdown: {
          title: "Disponible par entrepôt",
          kind: "bars",
          unit: "int",
          items: data.byWarehouse.map((row) => ({
            label: row.name,
            value: row.availableQty,
          })),
        },
      };
    }

    if (moduleKey === "delivery") {
      const res = await fetchDeliveryStats({});
      if (!res.ok || !res.data.available) return null;
      const data = res.data;
      const points = data.series.map((point) => ({
        label: formatBucket(point.bucket, data.range.granularity, locale),
        value: point.delivered,
      }));
      const delivered = points.map((point) => point.value);
      return {
        ...relativeView(
          "delivery",
          "Livraison",
          "/delivery",
          rangeLabel(data.range),
        ),
        metrics: [
          metric("Livraisons", data.kpis.shipments, "int", locale),
          metric("Livrées", data.kpis.delivered, "int", locale, delivered),
          metric("En cours", data.kpis.inProgress, "int", locale),
          {
            label: "Ponctualité",
            value:
              data.kpis.onTimeRate == null
                ? "—"
                : formatInsightValue(data.kpis.onTimeRate, "pct", locale),
          },
        ],
        trend: { title: "Livraisons effectuées", unit: "int", points },
        breakdown: {
          title: "Statut des tournées",
          kind: "donut",
          unit: "int",
          items: [...data.byStatus]
            .sort((a, b) => b.count - a.count)
            .slice(0, 4)
            .map((row) => ({
              label: DELIVERY_STATUS_LABELS[row.status] ?? row.status,
              value: row.count,
            })),
        },
      };
    }

    if (moduleKey === "procurement") {
      const res = await fetchProcurementStats({});
      if (!res.ok || !res.data.available) return null;
      const data = res.data;
      const points = data.series.map((point) => ({
        label: formatBucket(point.bucket, data.range.granularity, locale),
        value: point.orderedTnd,
      }));
      const ordered = points.map((point) => point.value);
      return {
        ...relativeView(
          "procurement",
          "Achats",
          "/procurement",
          rangeLabel(data.range),
        ),
        metrics: [
          metric("Commandes", data.kpis.poCount, "int", locale),
          metric(
            "Montant commandé",
            data.kpis.orderedTnd,
            "money",
            locale,
            ordered,
          ),
          metric("Réceptionné", data.kpis.receivedTnd, "money", locale),
          metric("En retard", data.kpis.lateCount, "int", locale),
        ],
        trend: { title: "Achats engagés", unit: "money", points },
        breakdown: {
          title: "Top fournisseurs",
          kind: "bars",
          unit: "money",
          items: data.topSuppliers.slice(0, 4).map((row) => ({
            label: row.name,
            value: row.orderedTnd,
          })),
        },
      };
    }

    return null;
  } catch {
    return null;
  }
}

function InsightCard({ item, index }: { item: InsightMetric; index: number }) {
  const { t } = useUiT();
  const Icon = metricIcon(item.label);
  return (
    <article
      className="a-card a-stagger-in group relative overflow-hidden rounded-[var(--a-radius-md)] p-4"
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-a-fg-subtle">
          {t(item.label)}
        </p>
        <span
          className="flex size-6 shrink-0 items-center justify-center rounded-[var(--a-radius-sm)] bg-a-accent-muted text-a-accent transition-transform duration-200 group-hover:-translate-y-0.5"
          aria-hidden
        >
          <Icon className="size-3.5" strokeWidth={1.9} />
        </span>
      </div>
      <p className="a-mono a-tabular mt-2 text-[length:var(--a-text-xl)] font-semibold tracking-tight text-a-fg">
        {item.value}
      </p>
      <div className="mt-2 flex items-end justify-between gap-2">
        {item.delta ? (
          <span
            className={cn(
              "a-mono text-[length:var(--a-text-xs)] font-medium",
              TONE_CLASS[item.deltaTone ?? "neutral"],
            )}
          >
            {item.delta}
          </span>
        ) : (
          <span className="text-[11px] text-a-fg-subtle">
            {t(item.hint ?? "période en cours")}
          </span>
        )}
        {item.spark && item.spark.length > 1 ? (
          <Sparkline
            values={item.spark}
            ariaLabel={`${t(item.label)} — ${t("tendance")}`}
            width={76}
            height={22}
            className="opacity-80"
          />
        ) : null}
      </div>
    </article>
  );
}

/** Maps a feature module key to the matching statistics tab. */
const ANALYTICS_TAB_BY_MODULE: Record<string, string> = {
  sales: "sales",
  products: "products",
  fleet: "fuel",
  finance: "finance",
  accounting: "finance",
  tax: "finance",
  cash: "cash",
  inventory: "inventory",
  hr: "hr",
  production: "materials",
  maintenance: "materials",
  delivery: "delivery",
  documents: "delivery",
  procurement: "procurement",
  suppliers: "procurement",
  customers: "customer-products",
  traceability: "materials",
  quality: "materials",
  haccp: "materials",
  automation: "overview",
  forge: "overview",
};

/**
 * Module KPI + charts — live analytics where instrumented, demo fixtures
 * (badged) elsewhere. Purely read-only: nothing is written to the database.
 */
export function ModuleInsights({
  module,
  className,
}: {
  module: string;
  className?: string;
}) {
  const locale = useHydratedLocale();
  const { t } = useUiT();
  const { data: registry } = useMeRegistry();
  // Live analytics endpoints are gated by the `analytics` module: skip the
  // fetch (and the stats link) when the license/registry does not include it.
  const analyticsOn = registry.modules.some((m) => m.key === "analytics");
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    void (async () => {
      const live = analyticsOn ? await loadLiveInsight(module, locale) : null;
      if (cancelled) return;
      setState({
        kind: "ready",
        view:
          live && insightIsFilled(live)
            ? live
            : buildDemoInsight(module, locale),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [module, locale, analyticsOn]);

  if (state.kind === "loading") {
    return (
      <section
        className={cn("space-y-3", className)}
        aria-busy="true"
        aria-label="Indicateurs du module"
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="a-card flex min-h-[7.25rem] flex-col justify-between rounded-[var(--a-radius-md)] p-4"
            >
              <ASkeleton className="h-3 w-24" />
              <ASkeleton className="h-7 w-28" />
              <ASkeleton className="h-3 w-32" />
            </div>
          ))}
        </div>
        <div className="grid gap-3 lg:grid-cols-5">
          <div className="a-card p-4 lg:col-span-3">
            <ASkeleton className="h-4 w-40" />
            <ASkeleton className="mt-4 h-40 w-full" />
          </div>
          <div className="a-card p-4 lg:col-span-2">
            <ASkeleton className="h-4 w-32" />
            <ASkeleton className="mt-4 h-40 w-full" />
          </div>
        </div>
      </section>
    );
  }

  const { view } = state;
  const analyticsTab = ANALYTICS_TAB_BY_MODULE[module];
  const formatTrend = (value: number) =>
    formatInsightValue(value, view.trend.unit, locale);
  const formatBreakdown = (value: number) =>
    formatInsightValue(value, view.breakdown.unit, locale);

  return (
    <section
      className={cn("space-y-3", className)}
      aria-label={`${t("Indicateurs")} · ${t(view.title)}`}
    >
      <header className="flex flex-wrap items-end justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle">
            {t("Pilotage ·")} {t(view.periodLabel)}
          </p>
          <h2 className="mt-0.5 text-[length:var(--a-text-lg)] font-medium tracking-[var(--a-tracking-title)] text-a-fg">
            {t(view.title)}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {view.demo ? (
            <span
              className="rounded-[var(--a-radius-pill)] border border-[color:var(--a-border-subtle)] bg-a-surface-3 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-a-fg-subtle"
              title={t(
                "Données fictives de démonstration — aucun écrit en base",
              )}
            >
              {t("Démo")}
            </span>
          ) : null}
          {analyticsOn && analyticsTab ? (
            <Link
              href={`/analytics?tab=${analyticsTab}`}
              prefetch={false}
              className="inline-flex items-center gap-1 rounded-[var(--a-radius-pill)] border border-[color:var(--a-border-subtle)] bg-a-surface-2 px-2.5 py-1 text-[length:var(--a-text-sm)] font-medium text-a-fg transition-colors hover:bg-a-surface-3"
            >
              <BarChart3 className="size-3.5 text-a-accent" aria-hidden />
              {t("Voir les statistiques")}
            </Link>
          ) : null}
          <Link
            href={view.href}
            prefetch={false}
            className="inline-flex items-center gap-1 text-[length:var(--a-text-sm)] font-medium text-a-accent underline-offset-2 transition-colors hover:underline"
          >
            {t("Ouvrir")}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {view.metrics.map((item, index) => (
          <InsightCard key={item.label} item={item} index={index} />
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-5">
        <article className="a-card a-stagger-in rounded-[var(--a-radius-md)] p-4 lg:col-span-3">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h3 className="text-[11px] font-medium uppercase tracking-[0.1em] text-a-fg-subtle">
              {t(view.trend.title)}
            </h3>
            <span className="a-mono text-[10px] text-a-fg-subtle">
              {t(view.periodLabel)}
            </span>
          </div>
          <TrendChart
            points={view.trend.points}
            formatValue={formatTrend}
            ariaLabel={`${t(view.trend.title)} — ${t(view.periodLabel)}`}
            height={176}
          />
        </article>

        <article className="a-card a-stagger-in rounded-[var(--a-radius-md)] p-4 lg:col-span-2">
          <h3 className="mb-3 text-[11px] font-medium uppercase tracking-[0.1em] text-a-fg-subtle">
            {t(view.breakdown.title)}
          </h3>
          {view.breakdown.kind === "donut" ? (
            <DonutChart
              items={view.breakdown.items}
              formatValue={formatBreakdown}
              ariaLabel={t(view.breakdown.title)}
              size={124}
              emptyLabel={t("Aucune répartition disponible.")}
            />
          ) : (
            <BarList
              items={view.breakdown.items}
              formatValue={formatBreakdown}
              ariaLabel={t(view.breakdown.title)}
              emptyLabel={t("Aucune répartition disponible.")}
            />
          )}
        </article>
      </div>

      {view.demo ? (
        <p className="px-1 text-[11px] text-a-fg-subtle">
          {t(
            "Données fictives de démonstration — remplacées automatiquement dès que le module fournit des données réelles.",
          )}
        </p>
      ) : null}
    </section>
  );
}

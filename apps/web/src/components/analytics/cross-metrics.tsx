"use client";

import { useMemo, useState } from "react";
import { AEmptyState } from "@/components/a";
import { MultiTrendChart } from "@/components/analytics/charts";
import { AnalyticsSection } from "@/components/analytics/analytics-visibility";
import type { ChartTone } from "@/components/analytics/charts";
import type {
  AnalyticsGranularity,
  DeliveryStats,
  FuelStats,
  MaterialsStats,
  SalesStats,
} from "@/lib/analytics";
import { formatBucket, formatInt, formatLiters, formatMoney, formatQty } from "@/lib/analytics-format";

type MetricId = "revenue" | "orders" | "delivered" | "fuel" | "materials";

type MetricDef = {
  id: MetricId;
  label: string;
  tone: ChartTone;
  format: (value: number) => string;
  series: { bucket: string; value: number }[];
};

export function CrossMetricsPanel({
  sales,
  delivery,
  fuel,
  materials,
  granularity,
  locale,
}: {
  sales: SalesStats | null;
  delivery: DeliveryStats | null;
  fuel: FuelStats | null;
  materials: MaterialsStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
}) {
  const [hidden, setHidden] = useState<Set<MetricId>>(() => new Set());
  const [normalize, setNormalize] = useState(true);

  const metrics = useMemo<MetricDef[]>(() => {
    const rows: MetricDef[] = [];
    if (sales) {
      rows.push({
        id: "revenue",
        label: "Chiffre d'affaires",
        tone: "accent",
        format: (value) => formatMoney(value, locale),
        series: sales.series.map((row) => ({
          bucket: row.bucket,
          value: row.revenueTnd,
        })),
      });
      rows.push({
        id: "orders",
        label: "Commandes",
        tone: "success",
        format: (value) => formatInt(value, locale),
        series: sales.series.map((row) => ({
          bucket: row.bucket,
          value: row.orders,
        })),
      });
    }
    if (delivery) {
      rows.push({
        id: "delivered",
        label: "Livraisons",
        tone: "warning",
        format: (value) => formatInt(value, locale),
        series: delivery.series.map((row) => ({
          bucket: row.bucket,
          value: row.delivered,
        })),
      });
    }
    if (fuel) {
      rows.push({
        id: "fuel",
        label: "Carburant",
        tone: "danger",
        format: (value) => formatLiters(value, locale),
        series: fuel.series.map((row) => ({
          bucket: row.bucket,
          value: row.liters,
        })),
      });
    }
    if (materials) {
      rows.push({
        id: "materials",
        label: "Matières",
        tone: "warning",
        format: (value) => formatQty(value, locale),
        series: materials.series.map((row) => ({
          bucket: row.bucket,
          value: row.qty,
        })),
      });
    }
    return rows.filter((row) =>
      row.series.some((point) => point.value !== 0),
    );
  }, [sales, delivery, fuel, materials, locale]);

  const labels = useMemo(() => {
    const buckets = new Set<string>();
    for (const metric of metrics) {
      for (const point of metric.series) buckets.add(point.bucket);
    }
    return [...buckets].sort();
  }, [metrics]);

  if (metrics.length < 2) {
    return (
      <AnalyticsSection
        title="Croisement de métriques"
        description="Superpose plusieurs indicateurs sur un même graphique (base 100)."
      >
        <AEmptyState
          title="Pas assez d'indicateurs sur la période"
          description="Le croisement s'active dès que deux métriques (ventes, commandes, livraisons, carburant, matières) ont des valeurs."
        />
      </AnalyticsSection>
    );
  }

  const visible = metrics.filter((metric) => !hidden.has(metric.id));
  const series = visible.map((metric) => ({
    id: metric.id,
    label: metric.label,
    tone: metric.tone,
    values: labels.map(
      (bucket) =>
        metric.series.find((point) => point.bucket === bucket)?.value ?? 0,
    ),
  }));

  return (
    <AnalyticsSection
      title="Croisement de métriques"
      description="Un seul graphique pour comparer plusieurs indicateurs — mode base 100 pour neutraliser les échelles."
      action={
        <label className="flex items-center gap-2 text-[11px] text-a-fg-muted">
          <input
            type="checkbox"
            checked={normalize}
            onChange={(event) => setNormalize(event.target.checked)}
            style={{ accentColor: "var(--a-accent)" }}
          />
          Base 100
        </label>
      }
    >
      <div className="mb-3 flex flex-wrap gap-2">
        {metrics.map((metric) => {
          const active = !hidden.has(metric.id);
          return (
            <button
              key={metric.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                const next = new Set(hidden);
                if (active) {
                  if (visible.length <= 2) return;
                  next.add(metric.id);
                } else {
                  next.delete(metric.id);
                }
                setHidden(next);
              }}
              className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                active
                  ? "border-a-border-strong bg-a-surface-3 text-a-fg"
                  : "border-a-border-subtle text-a-fg-subtle"
              }`}
            >
              {metric.label}
            </button>
          );
        })}
      </div>
      <MultiTrendChart
        labels={labels.map((bucket) => formatBucket(bucket, granularity, locale))}
        series={series}
        formatValue={(value) => formatInt(value, locale)}
        ariaLabel="Croisement de plusieurs métriques par période"
        normalize={normalize}
        height={260}
      />
      <p className="mt-2 text-[11px] text-a-fg-subtle">
        {normalize
          ? "Base 100 : chaque courbe démarre à 100 sur sa première valeur non nulle — compare des volumes d'échelles différentes."
          : "Valeurs brutes : les unités diffèrent (TND, unités, litres) — le survol affiche la valeur exacte de chaque métrique."}
      </p>
    </AnalyticsSection>
  );
}

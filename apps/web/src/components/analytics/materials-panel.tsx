"use client";

import {
  AKpiCard,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import {
  BarList,
  DonutChart,
  HeatmapChart,
  TrendChart,
} from "@/components/analytics/charts";
import { AnalyticsSection } from "@/components/analytics/analytics-visibility";
import { WEEKDAY_LABELS } from "@/components/analytics/domain-panels";
import type {
  AnalyticsGranularity,
  AnalyticsLoadState,
  MaterialsStats,
} from "@/lib/analytics";
import {
  deltaLabel,
  deltaTone,
  downloadCsv,
  formatBucket,
  formatInt,
  formatQty,
} from "@/lib/analytics-format";

export function MaterialsPanel({
  state,
  previous,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<MaterialsStats>;
  previous: MaterialsStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  if (state.kind === "loading" || state.kind === "idle") {
    return <ASkeleton className="h-72 w-full" />;
  }
  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }
  if (state.kind === "error") {
    return <AErrorState message={state.message} retryable onRetry={onRetry} />;
  }
  const data = state.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Stock inactif"
        description="Activez Stock pour suivre la consommation des matières et des emballages."
      />
    );
  }

  const exportCsv = () => {
    downloadCsv(
      `statistiques-matieres-${data.range.from}-${data.range.to}.csv`,
      [
        ["Période", "Quantité sortie", "Mouvements"],
        ...data.series.map((row) => [row.bucket, row.qty, row.movements]),
        ["Matière", "SKU", "Famille", "Quantité", "Unité", "Sorties"],
        ...data.byMaterial.map((row) => [
          row.name,
          row.sku,
          row.typeLabel ?? row.typeKey,
          row.qty,
          row.uom,
          row.movements,
        ]),
      ],
    );
  };

  const hasMovements = data.kpis.movements > 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Matières consommées"
          value={formatQty(data.kpis.consumedQty, locale)}
          delta={
            previous
              ? deltaLabel(
                  data.kpis.consumedQty,
                  previous.kpis.consumedQty,
                  locale,
                )
              : `${formatInt(data.kpis.materialsUsed, locale)} matières`
          }
          deltaTone={
            previous
              ? deltaTone(data.kpis.consumedQty, previous.kpis.consumedQty)
              : "neutral"
          }
        />
        <AKpiCard
          label="Sorties de stock"
          value={formatInt(data.kpis.movements, locale)}
          delta={`${formatQty(data.kpis.avgPerDay, locale)} par jour`}
        />
        <AKpiCard
          label="Matière principale"
          value={data.kpis.topMaterial ?? "—"}
          delta={
            data.kpis.topMaterial
              ? `${formatQty(data.kpis.topMaterialQty, locale)} sortis`
              : "Aucune sortie"
          }
        />
        <AKpiCard
          label="Famille dominante"
          value={data.kpis.topFamily ?? "—"}
          delta="Part de la consommation"
        />
      </div>

      <AnalyticsSection
        title="Consommation dans le temps"
        description="Somme des sorties de stock par période (production, chaudière, emballage…)."
        action={
          hasMovements ? (
            <AButton type="button" size="sm" variant="outline" onClick={exportCsv}>
              Exporter CSV
            </AButton>
          ) : null
        }
      >
        {hasMovements ? (
          <TrendChart
            points={data.series.map((row) => ({
              label: formatBucket(row.bucket, granularity, locale),
              value: row.qty,
            }))}
            formatValue={(value) => formatQty(value, locale)}
            ariaLabel="Quantité de matières consommées par période"
            height={220}
          />
        ) : (
          <AEmptyState
            title="Aucune sortie de matière sur la période"
            description="Enregistrez une sortie de stock (production, chaudière, emballage) pour alimenter ce graphique."
          />
        )}
      </AnalyticsSection>

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection
          title="Répartition par famille"
          description="Matières premières, emballages, fournitures et consommables."
        >
          <DonutChart
            items={data.byFamily.map((row) => ({
              label: row.typeLabel ?? row.typeKey,
              value: row.qty,
            }))}
            formatValue={(value) => formatQty(value, locale)}
            ariaLabel="Répartition de la consommation par famille de produit"
            centerLabel={formatQty(data.kpis.consumedQty, locale)}
            emptyLabel="Aucune consommation enregistrée."
          />
        </AnalyticsSection>
        <AnalyticsSection
          title="Top matières"
          description="Les 10 matières les plus consommées sur la période."
        >
          <BarList
            items={data.byMaterial.slice(0, 10).map((row) => ({
              label: row.name,
              value: row.qty,
              hint: [row.sku, row.typeLabel, row.uom]
                .filter(Boolean)
                .join(" · "),
            }))}
            formatValue={(value) => formatQty(value, locale)}
            ariaLabel="Matières les plus consommées"
            emptyLabel="Aucune matière consommée."
          />
        </AnalyticsSection>
      </div>

      <AnalyticsSection
        title="Saisonnalité des sorties"
        description="Jour de semaine × heure des sorties de stock — repère les pics de production."
      >
        <HeatmapChart
          cells={data.heatmap}
          weekdayLabels={WEEKDAY_LABELS}
          ariaLabel="Carte de chaleur des sorties de stock par jour et heure"
        />
      </AnalyticsSection>

      <AnalyticsSection
        title="Détail des matières"
        description="Quantités sorties et nombre de mouvements par matière."
      >
        <ASoftTable>
          <ASoftThead>
            <ASoftTr>
              <ASoftTh>Matière</ASoftTh>
              <ASoftTh>SKU</ASoftTh>
              <ASoftTh>Famille</ASoftTh>
              <ASoftTh className="text-right">Quantité</ASoftTh>
              <ASoftTh className="text-right">Sorties</ASoftTh>
            </ASoftTr>
          </ASoftThead>
          <tbody>
            {data.byMaterial.map((row) => (
              <ASoftTr key={row.productId}>
                <ASoftTd>{row.name}</ASoftTd>
                <ASoftTd className="a-mono text-a-fg-muted">{row.sku}</ASoftTd>
                <ASoftTd>{row.typeLabel ?? row.typeKey}</ASoftTd>
                <ASoftTd className="a-mono a-tabular text-right">
                  {formatQty(row.qty, locale)} {row.uom}
                </ASoftTd>
                <ASoftTd className="a-mono a-tabular text-right">
                  {formatInt(row.movements, locale)}
                </ASoftTd>
              </ASoftTr>
            ))}
          </tbody>
        </ASoftTable>
      </AnalyticsSection>
    </div>
  );
}

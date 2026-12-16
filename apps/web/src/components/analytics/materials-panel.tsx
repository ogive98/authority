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
import {
  CircularKpiRow,
  ComparativeKpiGrid,
  PanelEnrichment,
  RadarCard,
} from "@/components/analytics/insight-enrichment";
import { analyzeSeries } from "@/lib/analytics-insight";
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
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.qty,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const topMaterialShare =
    data.kpis.consumedQty > 0
      ? (data.kpis.topMaterialQty / data.kpis.consumedQty) * 100
      : null;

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
            zones={analysis.zones}
          />
        ) : (
          <AEmptyState
            title="Aucune sortie de matière sur la période"
            description="Enregistrez une sortie de stock (production, chaudière, emballage) pour alimenter ce graphique."
          />
        )}
      </AnalyticsSection>

      <PanelEnrichment
        subject="la consommation de matières"
        points={seriesPoints}
        format={(value) => formatQty(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        previousTotal={previous?.kpis.consumedQty ?? null}
        stats={[
          {
            label: "Sorties de stock",
            value: formatInt(data.kpis.movements, locale),
            hint: `${formatQty(data.kpis.avgPerDay, locale)} / jour`,
          },
          {
            label: "Matière principale",
            value:
              topMaterialShare != null
                ? `${topMaterialShare.toLocaleString(undefined, { maximumFractionDigits: 1 })} %`
                : "—",
            hint: data.kpis.topMaterial ?? "—",
            tone: "success",
          },
        ]}
        notes={[
          data.kpis.topFamily
            ? `Famille dominante : ${data.kpis.topFamily}.`
            : null,
        ]}
      />

      {previous ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <ComparativeKpiGrid
            title="Matières — actuel vs précédent"
            items={[
              {
                label: "Quantité consommée",
                current: data.kpis.consumedQty,
                reference: previous.kpis.consumedQty,
                format: (value) => formatQty(value, locale),
              },
              {
                label: "Sorties de stock",
                current: data.kpis.movements,
                reference: previous.kpis.movements,
                format: (value) => formatInt(value, locale),
              },
              {
                label: "Matières utilisées",
                current: data.kpis.materialsUsed,
                reference: previous.kpis.materialsUsed,
                format: (value) => formatInt(value, locale),
              },
              {
                label: "Moyenne par jour",
                current: data.kpis.avgPerDay,
                reference: previous.kpis.avgPerDay,
                format: (value) => formatQty(value, locale),
              },
            ]}
          />
          <RadarCard
            title="Radar des matières"
            description="Profil période actuelle / période précédente (échelle propre par axe)."
            axes={[
              { label: "Quantité" },
              { label: "Sorties" },
              { label: "Matières" },
              { label: "Moyenne / jour" },
              { label: "Top matière" },
            ]}
            series={[
              {
                id: "current",
                label: "Période actuelle",
                tone: "accent",
                values: [
                  data.kpis.consumedQty,
                  data.kpis.movements,
                  data.kpis.materialsUsed,
                  data.kpis.avgPerDay,
                  data.kpis.topMaterialQty,
                ],
              },
              {
                id: "previous",
                label: "Période précédente",
                tone: "warning",
                values: [
                  previous.kpis.consumedQty,
                  previous.kpis.movements,
                  previous.kpis.materialsUsed,
                  previous.kpis.avgPerDay,
                  previous.kpis.topMaterialQty,
                ],
              },
            ]}
            ariaLabel="Profil des matières consommées : période actuelle comparée à la période précédente"
          />
        </div>
      ) : null}

      {hasMovements ? (
        <CircularKpiRow
          title="Matières — concentration"
          description="Poids de la matière principale et de la famille dominante dans la consommation."
          items={[
            {
              label: "Matière principale",
              display:
                topMaterialShare != null
                  ? `${topMaterialShare.toLocaleString(undefined, { maximumFractionDigits: 1 })} %`
                  : "—",
              value: topMaterialShare,
              hint: data.kpis.topMaterial ?? "—",
              tone: "success",
              ariaLabel: "Part de la matière principale dans la consommation",
            },
            {
              label: "Famille dominante",
              display: data.kpis.topFamily ?? "—",
              value: (() => {
                const top = [...data.byFamily].sort((a, b) => b.qty - a.qty)[0];
                return top && data.kpis.consumedQty > 0
                  ? (top.qty / data.kpis.consumedQty) * 100
                  : null;
              })(),
              hint: "part de la consommation",
              tone: "accent",
              ariaLabel: "Part de la famille dominante dans la consommation",
            },
            {
              label: "Matières actives",
              display: formatInt(data.kpis.materialsUsed, locale),
              value: null,
              hint: "sur la période",
              tone: "accent",
              ariaLabel: "Nombre de matières consommées",
            },
          ]}
        />
      ) : null}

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

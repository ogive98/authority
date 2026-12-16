"use client";

import {
  AKpiCard,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  ASkeleton,
} from "@/components/a";
import {
  BarList,
  ColumnChart,
  DonutChart,
} from "@/components/analytics/charts";
import { AnalyticsSection } from "@/components/analytics/analytics-visibility";
import {
  CircularKpiRow,
  ComparativeKpiGrid,
  PanelEnrichment,
} from "@/components/analytics/insight-enrichment";
import { analyzeSeries, zoneToneAt } from "@/lib/analytics-insight";
import type {
  AnalyticsGranularity,
  AnalyticsLoadState,
  LabelStats,
} from "@/lib/analytics";
import {
  deltaLabel,
  deltaTone,
  formatBucket,
  formatInt,
  formatPct,
} from "@/lib/analytics-format";

const JOB_STATUS_LABELS: Record<string, string> = {
  QUEUED: "En attente",
  CLAIMED: "Réclamées",
  PRINTED: "Imprimées",
  FAILED: "Échecs",
};

export function LabelsPanel({
  state,
  previous,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<LabelStats>;
  previous: LabelStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  if (state.kind === "loading" || state.kind === "idle") {
    return <ASkeleton className="h-64 w-full" />;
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
        title="Module Étiquettes inactif"
        description="Activez Étiquettes pour suivre les copies imprimées et les modèles utilisés."
      />
    );
  }

  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.copies,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const reprintShare =
    data.kpis.copies > 0 ? (data.kpis.reprints / data.kpis.copies) * 100 : null;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Étiquettes imprimées"
          value={formatInt(data.kpis.copies, locale)}
          delta={
            previous
              ? deltaLabel(data.kpis.copies, previous.kpis.copies, locale)
              : `${formatInt(data.kpis.jobs, locale)} travaux`
          }
          deltaTone={
            previous
              ? deltaTone(data.kpis.copies, previous.kpis.copies)
              : "neutral"
          }
        />
        <AKpiCard
          label="Modèles utilisés"
          value={formatInt(data.kpis.templates, locale)}
          delta="Sur la période"
        />
        <AKpiCard
          label="Réimpressions"
          value={formatInt(data.kpis.reprints, locale)}
          deltaTone={data.kpis.reprints > 0 ? "warning" : "success"}
        />
        <AKpiCard
          label="En attente / échecs"
          value={`${formatInt(data.kpis.queued, locale)} / ${formatInt(data.kpis.failed, locale)}`}
          deltaTone={data.kpis.failed > 0 ? "danger" : "neutral"}
        />
      </div>

      <AnalyticsSection
        title="Étiquettes imprimées dans le temps"
        description="Copies réellement imprimées par période (toutes imprimantes)."
      >
        {data.kpis.copies > 0 ? (
          <ColumnChart
            points={data.series.map((row, index) => ({
              label: formatBucket(row.bucket, granularity, locale),
              value: row.copies,
              tone: zoneToneAt(index, analysis.zones) ?? "accent",
            }))}
            formatValue={(value) => formatInt(value, locale)}
            ariaLabel="Étiquettes imprimées par période"
          />
        ) : (
          <AEmptyState
            title="Aucune impression sur la période"
            description="Lancez une impression depuis le module Étiquettes pour alimenter cette série."
          />
        )}
      </AnalyticsSection>

      <PanelEnrichment
        subject="les étiquettes imprimées"
        points={seriesPoints}
        format={(value) => formatInt(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        previousTotal={previous?.kpis.copies ?? null}
        alerts={[
          data.kpis.failed > 0
            ? `${formatInt(data.kpis.failed, locale)} travail(aux) en échec sur la période.`
            : null,
          data.kpis.queued > 0
            ? `${formatInt(data.kpis.queued, locale)} travail(aux) encore en attente.`
            : null,
        ]}
        notes={[
          data.kpis.reprints > 0
            ? `Réimpressions : ${formatInt(data.kpis.reprints, locale)} (${formatPct(reprintShare, locale)} des copies).`
            : null,
        ]}
      />

      {previous ? (
        <ComparativeKpiGrid
          title="Étiquettes — actuel vs précédent"
          items={[
            {
              label: "Copies imprimées",
              current: data.kpis.copies,
              reference: previous.kpis.copies,
              format: (value) => formatInt(value, locale),
            },
            {
              label: "Travaux",
              current: data.kpis.jobs,
              reference: previous.kpis.jobs,
              format: (value) => formatInt(value, locale),
            },
            {
              label: "Modèles utilisés",
              current: data.kpis.templates,
              reference: previous.kpis.templates,
              format: (value) => formatInt(value, locale),
            },
            {
              label: "Réimpressions",
              current: data.kpis.reprints,
              reference: previous.kpis.reprints,
              format: (value) => formatInt(value, locale),
              invert: true,
            },
            {
              label: "Échecs",
              current: data.kpis.failed,
              reference: previous.kpis.failed,
              format: (value) => formatInt(value, locale),
              invert: true,
            },
          ]}
        />
      ) : null}

      <CircularKpiRow
        title="Étiquettes — qualité d'impression"
        description="Part des réimpressions et des échecs par rapport aux copies imprimées."
        items={[
          {
            label: "Réimpressions",
            display: formatPct(reprintShare, locale),
            value: reprintShare,
            hint: `${formatInt(data.kpis.reprints, locale)} copie(s)`,
            tone:
              reprintShare == null || reprintShare <= 5
                ? "success"
                : reprintShare <= 15
                  ? "warning"
                  : "danger",
            ariaLabel: "Part des réimpressions dans les copies imprimées",
          },
          {
            label: "Échecs",
            display: formatInt(data.kpis.failed, locale),
            value:
              data.kpis.jobs > 0
                ? (data.kpis.failed / data.kpis.jobs) * 100
                : null,
            hint: `${formatInt(data.kpis.jobs, locale)} travaux`,
            tone: data.kpis.failed > 0 ? "danger" : "success",
            ariaLabel: "Part des travaux en échec",
          },
          {
            label: "En attente",
            display: formatInt(data.kpis.queued, locale),
            value:
              data.kpis.jobs > 0
                ? (data.kpis.queued / data.kpis.jobs) * 100
                : null,
            hint: "file d'impression",
            tone: "warning",
            ariaLabel: "Part des travaux en attente",
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection
          title="Par modèle d'étiquette"
          description="Copies imprimées par modèle — repère les étiquettes les plus produites."
        >
          <BarList
            items={data.byTemplate.map((row) => ({
              label: row.name,
              value: row.copies,
              hint: `${formatInt(row.jobs, locale)} travaux`,
            }))}
            formatValue={(value) => formatInt(value, locale)}
            ariaLabel="Copies imprimées par modèle"
            emptyLabel="Aucun modèle imprimé."
          />
        </AnalyticsSection>
        <AnalyticsSection
          title="Statut des travaux"
          description="Répartition des travaux d'impression lancés sur la période."
        >
          <DonutChart
            items={data.byStatus.map((row) => ({
              label: JOB_STATUS_LABELS[row.status] ?? row.status,
              value: row.count,
            }))}
            formatValue={(value) => formatInt(value, locale)}
            ariaLabel="Répartition des travaux d'impression par statut"
            centerLabel={formatInt(data.kpis.jobs, locale)}
            emptyLabel="Aucun travail sur la période."
          />
        </AnalyticsSection>
      </div>
    </div>
  );
}

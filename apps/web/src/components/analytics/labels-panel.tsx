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
            points={data.series.map((row) => ({
              label: formatBucket(row.bucket, granularity, locale),
              value: row.copies,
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

"use client";

/**
 * Shared statistics enrichment layer: granularity switch (Jour / Semaine /
 * Mois), richer numeric summary, automatic "Rapport express", peak/trough
 * legend, comparative KPIs, radar and circular KPIs.
 *
 * Everything is derived from the real API series/KPIs — deterministic, no
 * fabricated business numbers.
 */

import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { AnalyticsSection } from "@/components/analytics/analytics-visibility";
import {
  CircularKpi,
  ComparativeBars,
  RadarChart,
  ZoneLegend,
} from "@/components/analytics/charts";
import type {
  CircularKpiProps,
  ComparativeItem,
  RadarAxis,
  RadarSeries,
} from "@/components/analytics/charts";
import {
  GRANULARITY_OPTIONS,
  analyzeSeries,
  buildExpressReport,
  formatSignedPct,
  granularityMeta,
  type InsightPoint,
  type SeriesAnalysis,
} from "@/lib/analytics-insight";
import type { AnalyticsGranularity } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlNumber } from "@/lib/i18n/format";

/* ------------------------------------------------------------------ */
/* Page-level granularity controls                                     */
/* ------------------------------------------------------------------ */

export type AnalyticsControlsValue = {
  granularity: AnalyticsGranularity;
  setGranularity: (value: AnalyticsGranularity) => void;
};

const AnalyticsControlsContext = createContext<AnalyticsControlsValue | null>(
  null,
);

export function AnalyticsControlsProvider({
  value,
  children,
}: {
  value: AnalyticsControlsValue;
  children: ReactNode;
}) {
  return (
    <AnalyticsControlsContext.Provider value={value}>
      {children}
    </AnalyticsControlsContext.Provider>
  );
}

export function useAnalyticsControls(): AnalyticsControlsValue | null {
  return useContext(AnalyticsControlsContext);
}

/** Segmented Jour / Semaine / Mois switch (updates the page-level query). */
export function GranularitySwitch({
  value,
  onChange,
  className,
  label = "Granularité",
}: {
  value: AnalyticsGranularity;
  onChange?: (value: AnalyticsGranularity) => void;
  className?: string;
  label?: string;
}) {
  const controls = useAnalyticsControls();
  const set = onChange ?? controls?.setGranularity;
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex items-center rounded-[var(--a-radius-pill)] border border-a-border-subtle bg-a-surface-2 p-0.5",
        className,
      )}
    >
      {GRANULARITY_OPTIONS.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            disabled={!set && !active}
            onClick={() => {
              if (!active && set) set(option.id);
            }}
            className={cn(
              "rounded-[var(--a-radius-pill)] px-2.5 py-1 text-[11px] font-medium transition-colors",
              active
                ? "bg-a-accent text-a-accent-fg shadow-sm"
                : "text-a-fg-muted hover:text-a-fg",
              !set && !active ? "cursor-default opacity-60" : "",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Numeric summary + "Rapport express"                                 */
/* ------------------------------------------------------------------ */

export type EnrichmentStat = {
  label: string;
  value: string;
  hint?: string;
  tone?: "neutral" | "success" | "warning" | "danger";
};

const STAT_TONE_CLASS: Record<NonNullable<EnrichmentStat["tone"]>, string> = {
  neutral: "text-a-fg",
  success: "text-a-success",
  warning: "text-a-warning",
  danger: "text-a-danger",
};

function SummaryTile({ stat }: { stat: EnrichmentStat }) {
  return (
    <div className="rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-3 py-2">
      <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-a-fg-subtle">
        {stat.label}
      </p>
      <p
        className={cn(
          "a-mono a-tabular mt-0.5 text-[length:var(--a-text-sm)] font-semibold",
          STAT_TONE_CLASS[stat.tone ?? "neutral"],
        )}
      >
        {stat.value}
      </p>
      {stat.hint ? (
        <p className="mt-0.5 truncate text-[10px] text-a-fg-subtle">
          {stat.hint}
        </p>
      ) : null}
    </div>
  );
}

export type PanelEnrichmentProps = {
  /** French subject inserted in the report, e.g. "le chiffre d'affaires HT". */
  subject: string;
  points: InsightPoint[];
  format: (value: number) => string;
  bucketLabel: (bucket: string) => string;
  granularity: AnalyticsGranularity;
  analysis?: SeriesAnalysis;
  /** Overrides the sum of `points` (e.g. a KPI covering a wider scope). */
  totalOverride?: number;
  previousTotal?: number | null;
  alerts?: Array<string | null | undefined | false>;
  notes?: Array<string | null | undefined | false>;
  /** Extra figures appended to the summary strip (rates, counts, …). */
  stats?: EnrichmentStat[];
  title?: string;
  description?: string;
  className?: string;
  showSwitch?: boolean;
  maxLines?: number;
};

/**
 * One block per panel: granularity switch, numeric summary strip (volume,
 * average, peak, trough, trend, dispersion), zone legend and the automatic
 * "Rapport express" (3 to 6 deterministic French bullets).
 */
export function PanelEnrichment({
  subject,
  points,
  format,
  bucketLabel,
  granularity,
  analysis: analysisProp,
  totalOverride,
  previousTotal,
  alerts,
  notes,
  stats = [],
  title = "Analyse & rapport express",
  description,
  className,
  showSwitch = true,
  maxLines = 6,
}: PanelEnrichmentProps) {
  const locale = useIntlLocale();
  const analysis = useMemo(
    () => analysisProp ?? analyzeSeries(points),
    [analysisProp, points],
  );
  const meta = granularityMeta(granularity);
  const total = totalOverride ?? analysis.total;
  const report = useMemo(
    () =>
      buildExpressReport({
        subject,
        points,
        format,
        bucketLabel,
        granularity,
        analysis,
        totalOverride,
        previousTotal,
        alerts,
        notes,
        maxLines,
      }),
    [
      subject,
      points,
      format,
      bucketLabel,
      granularity,
      analysis,
      totalOverride,
      previousTotal,
      alerts,
      notes,
      maxLines,
    ],
  );

  const summary: EnrichmentStat[] = [
    {
      label: "Total période",
      value: format(total),
      hint: `${analysis.activeCount}/${analysis.count} ${meta.plural} actifs`,
    },
    {
      label: `Moyenne ${meta.per}`,
      value: format(analysis.average),
      hint:
        analysis.dispersionPct != null
          ? `dispersion ± ${formatIntlNumber(analysis.dispersionPct, locale, { maximumFractionDigits: 1 })} %`
          : undefined,
    },
    {
      label: "Pointe",
      value: analysis.peak ? format(analysis.peak.value) : "—",
      hint: analysis.peak ? bucketLabel(analysis.peak.bucket) : undefined,
      tone: analysis.peak ? "success" : "neutral",
    },
    {
      label: "Creux",
      value: analysis.trough ? format(analysis.trough.value) : "—",
      hint: analysis.trough ? bucketLabel(analysis.trough.bucket) : undefined,
      tone:
        analysis.trough &&
        analysis.average > 0 &&
        analysis.trough.value < analysis.average
          ? "warning"
          : "neutral",
    },
    {
      label: "Tendance",
      value: formatSignedPct(analysis.trendPct, 1, locale),
      hint:
        analysis.trendPct == null
          ? "moins de deux points"
          : "fin vs début de période",
      tone:
        analysis.trendPct == null || Math.abs(analysis.trendPct) < 1
          ? "neutral"
          : analysis.trendPct > 0
            ? "success"
            : "warning",
    },
    ...stats,
  ];

  return (
    <AnalyticsSection
      title={title}
      description={
        description ??
        `Indicateurs calculés sur la série réelle (${analysis.count} ${meta.plural === "mois" ? "mois" : meta.plural}, pas ${meta.per}).`
      }
      action={
        showSwitch ? <GranularitySwitch value={granularity} /> : undefined
      }
      className={className}
    >
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {summary.map((stat) => (
          <SummaryTile key={stat.label} stat={stat} />
        ))}
      </div>
      {analysis.zones.length > 0 ? (
        <div className="mt-3">
          <ZoneLegend />
        </div>
      ) : null}
      <div className="mt-3 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 p-3">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.1em] text-a-fg-subtle">
            Rapport express
          </h3>
          <span className="a-mono text-[10px] text-a-fg-subtle">
            {meta.label.toLowerCase()} · {analysis.count} pts
          </span>
        </div>
        <ul className="space-y-1.5">
          {report.map((line, index) => (
            <li
              key={index}
              className="flex gap-2 text-[length:var(--a-text-xs)] leading-relaxed text-a-fg"
            >
              <span
                aria-hidden
                className="mt-[6px] size-1.5 shrink-0 rounded-full bg-a-accent"
              />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>
    </AnalyticsSection>
  );
}

/* ------------------------------------------------------------------ */
/* Comparative KPIs — current vs previous period / reference           */
/* ------------------------------------------------------------------ */

export function ComparativeKpiGrid({
  items,
  title = "Comparaison à la période précédente",
  description = "Écart en % entre la période sélectionnée et la période de référence.",
  currentLabel,
  referenceLabel,
  emptyLabel,
  className,
}: {
  items: ComparativeItem[];
  title?: string;
  description?: string;
  currentLabel?: string;
  referenceLabel?: string;
  emptyLabel?: string;
  className?: string;
}) {
  if (items.length === 0) return null;
  return (
    <AnalyticsSection
      title={title}
      description={description}
      className={className}
    >
      <ComparativeBars
        items={items}
        ariaLabel={title}
        currentLabel={currentLabel}
        referenceLabel={referenceLabel}
        emptyLabel={emptyLabel}
      />
    </AnalyticsSection>
  );
}

/* ------------------------------------------------------------------ */
/* Radar (spider) — multi-KPI profile, current vs previous             */
/* ------------------------------------------------------------------ */

export function RadarCard({
  axes,
  series,
  ariaLabel,
  title = "Profil multi-indicateurs",
  description = "Comparaison normalisée des indicateurs clés (chaque axe a sa propre échelle).",
  formatValue,
  emptyLabel,
  className,
}: {
  axes: RadarAxis[];
  series: RadarSeries[];
  ariaLabel: string;
  title?: string;
  description?: string;
  formatValue?: (value: number) => string;
  emptyLabel?: string;
  className?: string;
}) {
  if (axes.length < 3 || series.length === 0) return null;
  return (
    <AnalyticsSection
      title={title}
      description={description}
      className={className}
    >
      <RadarChart
        axes={axes}
        series={series}
        ariaLabel={ariaLabel}
        formatValue={formatValue}
        emptyLabel={emptyLabel}
      />
    </AnalyticsSection>
  );
}

/* ------------------------------------------------------------------ */
/* Circular KPIs — radial gauges / donuts                              */
/* ------------------------------------------------------------------ */

export type CircularKpiItem = CircularKpiProps & { key?: string };

export function CircularKpiRow({
  items,
  title = "Indicateurs circulaires",
  description = "Taux et parts clés de la période, en anneau radial.",
  className,
}: {
  items: CircularKpiItem[];
  title?: string;
  description?: string;
  className?: string;
}) {
  if (items.length === 0) return null;
  return (
    <AnalyticsSection
      title={title}
      description={description}
      className={className}
    >
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr))]">
        {items.map((item, index) => (
          <CircularKpi key={item.key ?? item.label ?? index} {...item} />
        ))}
      </div>
    </AnalyticsSection>
  );
}

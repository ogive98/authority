"use client";

import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, RefObject } from "react";
import { cn } from "@/lib/utils";
import { useUiT } from "@/lib/i18n/route-labels";
import { intlLocale } from "@/lib/i18n/format";
import { useCountUp } from "@/hooks/use-count-up";
import { useCountUpDisplay } from "@/components/shell/count-up-text";

export type ChartTone = "accent" | "success" | "warning" | "danger" | "info" | "signal";
export type ChartPoint = { label: string; value: number; tone?: ChartTone };
export type BarItem = { label: string; value: number; hint?: string };
export type DonutItem = { label: string; value: number };

const TONE_VAR: Record<ChartTone, string> = {
  accent: "var(--a-accent)",
  success: "var(--a-success)",
  warning: "var(--a-warning)",
  danger: "var(--a-danger)",
  info: "var(--a-info)",
  signal: "var(--a-signal)",
};

/** Role palette (UI-D-029, Constitution UI-D-056): lime action → blue context → graphite. */
export const SERIES_COLORS = [
  "var(--a-accent)",
  "var(--a-chart-sky)",
  "var(--a-fg-muted)",
  "var(--a-fg-subtle)",
  "var(--a-fg)",
] as const;

export function seriesColor(index: number): string {
  const count = SERIES_COLORS.length;
  return SERIES_COLORS[((index % count) + count) % count];
}

export type ChartDataState = "ready" | "loading" | "empty" | "error" | "unavailable";

const CHART_STATE_DEFAULT_LABEL: Record<Exclude<ChartDataState, "ready">, string> = {
  loading: "Chargement du graphique…",
  empty: "Aucune donnée sur la période",
  error: "Erreur de chargement des données",
  unavailable: "Données indisponibles",
};

export type ChartStateProps = {
  /** Data state contract (UI-D-030). Default "ready". */
  state?: ChartDataState;
  emptyLabel?: string;
  errorLabel?: string;
  unavailableLabel?: string;
};

function stateLabel(
  state: ChartDataState | undefined,
  labels: { emptyLabel?: string; errorLabel?: string; unavailableLabel?: string },
): string | undefined {
  if (state === "empty") return labels.emptyLabel;
  if (state === "error") return labels.errorLabel;
  if (state === "unavailable") return labels.unavailableLabel;
  return undefined;
}

/** Reserved-height placeholder for loading / empty / error / unavailable. */
function ChartStateNotice({
  state,
  ariaLabel,
  height,
  label,
  className,
}: {
  state: Exclude<ChartDataState, "ready">;
  ariaLabel?: string;
  height?: number;
  label?: string;
  className?: string;
}) {
  const text = label ?? CHART_STATE_DEFAULT_LABEL[state];
  const named = ariaLabel ? `${ariaLabel} · ${text}` : undefined;
  if (state === "loading") {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={named ?? text}
        data-chart-state="loading"
        className={cn(
          "flex w-full min-w-0 max-w-full items-end gap-2 overflow-hidden rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 p-3",
          className,
        )}
        style={{ height: height ?? 140 }}
      >
        {[0.45, 0.7, 0.55, 0.85, 0.6, 0.75, 0.5].map((ratio, index) => (
          <span
            key={index}
            aria-hidden
            className="block min-w-0 flex-1 animate-pulse rounded-t-[2px] bg-a-surface-4 motion-reduce:animate-none"
            style={{ height: `${Math.round(ratio * 100)}%` }}
          />
        ))}
      </div>
    );
  }
  return (
    <div
      role={state === "error" ? "alert" : "status"}
      aria-label={named}
      data-chart-state={state}
      className={cn(
        "flex w-full min-w-0 max-w-full items-center justify-center overflow-hidden rounded-[var(--a-radius-sm)] border border-dashed bg-a-surface-2 px-3 py-6 text-center text-[length:var(--a-text-sm)]",
        state === "error"
          ? "border-a-danger/40 text-a-danger"
          : "border-a-border-subtle text-a-fg-muted",
        className,
      )}
    >
      <span className="min-w-0 break-words">{text}</span>
    </div>
  );
}

function niceMax(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(value)));
  const scaled = value / power;
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return step * power;
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function useMeasuredWidth<T extends HTMLElement>(): [
  RefObject<T | null>,
  number,
] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(640);
  // Measure before paint: with a passive effect the SSR default (640) stays on
  // screen for one frame and overflows a narrower container.
  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const apply = (next: number) => {
      if (next > 0) setWidth(next);
    };
    apply(element.clientWidth);
    const observer = new ResizeObserver((entries) => {
      apply(entries[0]?.contentRect.width ?? 0);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function smoothPath(
  points: { x: number; y: number }[],
  minY: number,
  maxY: number,
): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  const clampY = (value: number) => Math.min(maxY, Math.max(minY, value));
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[index - 1] ?? points[index];
    const current = points[index];
    const next = points[index + 1];
    const after = points[index + 2] ?? next;
    const c1x = current.x + (next.x - previous.x) / 6;
    const c1y = clampY(current.y + (next.y - previous.y) / 6);
    const c2x = next.x - (after.x - current.x) / 6;
    const c2y = clampY(next.y - (after.y - current.y) / 6);
    path += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${next.x.toFixed(2)} ${next.y.toFixed(2)}`;
  }
  return path;
}

function tickIndexes(length: number, count = 6): number[] {
  if (length <= count) return Array.from({ length }, (_, index) => index);
  const indexes = new Set<number>();
  for (let step = 0; step < count; step += 1) {
    indexes.add(Math.round((step * (length - 1)) / (count - 1)));
  }
  return [...indexes].sort((a, b) => a - b);
}

/** Peak / trough band overlay on time charts (indices are bucket positions). */
export type ChartZone = {
  kind: "peak" | "trough";
  fromIndex: number;
  toIndex: number;
  label?: string;
};

const ZONE_TONE: Record<ChartZone["kind"], ChartTone> = {
  peak: "success",
  trough: "warning",
};

function zoneRects(
  zones: ChartZone[],
  count: number,
  left: number,
  right: number,
  step: number,
  sampleWidth: number,
): { x: number; width: number; zone: ChartZone }[] {
  const span = Math.max(0, right - left);
  return zones
    .map((zone) => {
      const from = Math.max(0, Math.min(count - 1, zone.fromIndex));
      const to = Math.max(from, Math.min(count - 1, zone.toIndex));
      const pad = step > 0 ? step / 2 : sampleWidth / 2;
      const rawFrom = count <= 1 ? left : left + from * step - pad;
      const rawTo = count <= 1 ? right : left + to * step + pad;
      const x = Math.max(left, Math.min(right, rawFrom));
      const xTo = Math.max(x, Math.min(right, rawTo));
      return { x, width: Math.max(2, xTo - x), zone };
    })
    .filter((rect) => span > 0 && rect.width > 0);
}

function ZoneBands({
  zones,
  count,
  left,
  right,
  step,
  top,
  height,
  sampleWidth,
}: {
  zones: ChartZone[];
  count: number;
  left: number;
  right: number;
  step: number;
  top: number;
  height: number;
  sampleWidth: number;
}) {
  if (zones.length === 0) return null;
  return (
    <>
      {zoneRects(zones, count, left, right, step, sampleWidth).map(
        ({ x, width, zone }, index) => {
          const tone = ZONE_TONE[zone.kind];
          const defaultLabel = zone.kind === "peak" ? "Pointe" : "Creux";
          return (
            <g key={`${zone.kind}-${zone.fromIndex}-${index}`}>
              <rect
                x={x}
                y={top}
                width={width}
                height={height}
                rx={4}
                fill={TONE_VAR[tone]}
                opacity={0.1}
                className="a-zone-band"
              />
              <rect
                x={x}
                y={top}
                width={width}
                height={2}
                rx={1}
                fill={TONE_VAR[tone]}
                opacity={0.55}
              />
              {width >= 34 ? (
                <text
                  x={x + width / 2}
                  y={top + 11}
                  textAnchor="middle"
                  fill={TONE_VAR[tone]}
                  style={{ fontSize: 9, fontWeight: 600 }}
                >
                  {zone.label ?? defaultLabel}
                </text>
              ) : null}
            </g>
          );
        },
      )}
    </>
  );
}

export type TrendChartProps = ChartStateProps & {
  points: ChartPoint[];
  formatValue: (value: number) => string;
  ariaLabel: string;
  height?: number;
  className?: string;
  /** Horizontal threshold line (average / previous period target). */
  reference?: { value: number; label?: string; tone?: ChartTone };
  /** Straight segments instead of the smooth curve — sharp peaks / troughs. */
  sawtooth?: boolean;
  /** Rows of the detail table shown when a point is hovered. */
  detail?: (index: number) => { label: string; value: string }[];
  /** Tinted peak / trough bands computed from the series. */
  zones?: ChartZone[];
};

/** Single-series area/line chart — cyan role, 240 ms draw-in, keyboard cursor. */
export function TrendChart({
  points,
  formatValue,
  ariaLabel,
  height = 200,
  className,
  reference,
  sawtooth = false,
  detail,
  zones = [],
  state = "ready",
  emptyLabel,
  errorLabel,
  unavailableLabel,
}: TrendChartProps) {
  const [containerRef, width] = useMeasuredWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");
  const max = useMemo(
    () =>
      niceMax(
        Math.max(
          0,
          ...points.map((point) => point.value),
          reference?.value ?? 0,
        ),
      ),
    [points, reference?.value],
  );

  if (state !== "ready") {
    return (
      <ChartStateNotice
        state={state}
        ariaLabel={ariaLabel}
        height={height}
        label={stateLabel(state, { emptyLabel, errorLabel, unavailableLabel })}
        className={className}
      />
    );
  }
  if (points.length === 0) {
    return (
      <ChartStateNotice
        state="empty"
        ariaLabel={ariaLabel}
        height={height}
        label={emptyLabel}
        className={className}
      />
    );
  }

  const areaGradId = `a-trend-area-${uid}`;
  const lineGradId = `a-trend-line-${uid}`;
  const pad = { top: 16, right: 8, bottom: 8, left: 8 };
  const innerWidth = Math.max(10, width - pad.left - pad.right);
  const innerHeight = Math.max(10, height - pad.top - pad.bottom);
  const step = points.length > 1 ? innerWidth / (points.length - 1) : 0;
  const coords = points.map((point, index) => ({
    x: pad.left + index * step,
    y: pad.top + (1 - point.value / max) * innerHeight,
  }));
  const line = sawtooth
    ? coords.map((coord, index) => `${index ? "L" : "M"} ${coord.x} ${coord.y}`).join(" ")
    : smoothPath(coords, pad.top, pad.top + innerHeight);
  const area =
    coords.length > 0
      ? `${line} L ${coords[coords.length - 1].x} ${pad.top + innerHeight} L ${coords[0].x} ${pad.top + innerHeight} Z`
      : "";

  const handleMove = (event: MouseEvent<HTMLDivElement>) => {
    if (points.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * width;
    const index =
      points.length > 1
        ? Math.round((x - pad.left) / step)
        : 0;
    setActive(Math.min(points.length - 1, Math.max(0, index)));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (points.length === 0) return;
    if (event.key === "Escape") {
      setActive(null);
      return;
    }
    let next: number | null = active;
    if (event.key === "ArrowRight") {
      next = Math.min(points.length - 1, active == null ? 0 : active + 1);
    } else if (event.key === "ArrowLeft") {
      next = Math.max(0, active == null ? points.length - 1 : active - 1);
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = points.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    setActive(next);
  };

  const ticks = tickIndexes(points.length);
  const activePoint = active !== null ? points[active] : null;
  const activeCoord = active !== null ? coords[active] : null;
  const activeDetail = active !== null && detail ? detail(active) : [];
  const anchorPct = activeCoord
    ? Math.max(0, Math.min(100, (activeCoord.x / Math.max(1, width)) * 100))
    : 0;
  const tooltipAlign = anchorPct < 22 ? "0%" : anchorPct > 78 ? "-100%" : "-50%";
  const referenceY =
    reference && max > 0
      ? pad.top +
        (1 - Math.min(1, Math.max(0, reference.value / max))) * innerHeight
      : null;

  return (
    <div className={cn("min-w-0 max-w-full overflow-hidden space-y-2", className)}>
      <div
        ref={containerRef}
        role="group"
        tabIndex={0}
        aria-label={ariaLabel}
        data-chart-root="trend"
        className="relative w-full overflow-hidden rounded-[var(--a-radius-sm)]"
        style={{ height }}
        onMouseMove={handleMove}
        onMouseLeave={() => setActive(null)}
        onKeyDown={handleKeyDown}
      >
        <div className="pointer-events-none absolute left-0 top-0 text-[10px] text-a-fg-subtle a-mono">
          {formatValue(max)}
        </div>
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          className="block"
        >
          <title>{ariaLabel}</title>
          <defs>
            <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor="var(--a-chart-sky)"
                stopOpacity={0.46}
              />
              <stop
                offset="45%"
                stopColor="var(--a-chart-sky-deep)"
                stopOpacity={0.2}
              />
              <stop
                offset="82%"
                stopColor="var(--a-chart-sky-deep)"
                stopOpacity={0.09}
              />
              <stop
                offset="100%"
                stopColor="var(--a-chart-sky)"
                stopOpacity={0.04}
              />
            </linearGradient>
            <linearGradient id={lineGradId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--a-chart-sky-deep)" />
              <stop offset="60%" stopColor="var(--a-chart-sky)" />
              <stop offset="100%" stopColor="var(--a-chart-sky)" />
            </linearGradient>
          </defs>
          {[0.2, 0.4, 0.6, 0.8].map((ratio) => (
            <line
              key={ratio}
              x1={pad.left}
              x2={width - pad.right}
              y1={pad.top + innerHeight * ratio}
              y2={pad.top + innerHeight * ratio}
              stroke="currentColor"
              strokeDasharray="2 7"
              className="text-a-fg"
              opacity={0.07}
            />
          ))}
          <line
            x1={pad.left}
            x2={width - pad.right}
            y1={pad.top + innerHeight}
            y2={pad.top + innerHeight}
            stroke="currentColor"
            className="text-a-border-strong"
            opacity={0.6}
          />
          <ZoneBands
            zones={zones}
            count={points.length}
            left={pad.left}
            right={width - pad.right}
            step={step}
            top={pad.top}
            height={innerHeight}
            sampleWidth={innerWidth}
          />
          {area ? (
            <path
              d={area}
              fill={`url(#${areaGradId})`}
              className="a-chart-area"
            />
          ) : null}
          {line ? (
            <>
              <path
                d={line}
                fill="none"
                stroke={`url(#${lineGradId})`}
                strokeWidth={7}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.12}
              />
              <path
                d={line}
                fill="none"
                stroke={`url(#${lineGradId})`}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={1}
                className="a-chart-line"
              />
            </>
          ) : null}
          {coords.length > 1 && coords.length <= 20
            ? coords.map((coord, index) => (
                <circle
                  key={index}
                  cx={coord.x}
                  cy={coord.y}
                  r={2}
                  fill="var(--a-surface-2)"
                  stroke="var(--a-chart-sky)"
                  strokeWidth={1.25}
                  opacity={0.85}
                />
              ))
            : null}
          {coords.length > 0 ? (
            <>
              <circle
                cx={coords[coords.length - 1].x}
                cy={coords[coords.length - 1].y}
                r={6}
                fill="var(--a-chart-sky)"
                opacity={0.16}
              />
              <circle
                cx={coords[coords.length - 1].x}
                cy={coords[coords.length - 1].y}
                r={3}
                fill="var(--a-chart-sky)"
                stroke="var(--a-surface-2)"
                strokeWidth={1.5}
              />
            </>
          ) : null}
          {referenceY != null ? (
            <>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={referenceY}
                y2={referenceY}
                stroke={TONE_VAR[reference?.tone ?? "warning"]}
                strokeWidth={1}
                strokeDasharray="6 4"
                opacity={0.75}
              />
              {reference?.label ? (
                <text
                  x={width - pad.right}
                  y={referenceY - 4}
                  textAnchor="end"
                  className="fill-a-fg-subtle"
                  style={{ fontSize: 9 }}
                >
                  {reference.label}
                </text>
              ) : null}
            </>
          ) : null}
          {activeCoord ? (
            <>
              <line
                x1={activeCoord.x}
                x2={activeCoord.x}
                y1={pad.top}
                y2={pad.top + innerHeight}
                stroke="currentColor"
                className="text-a-fg-muted"
                opacity={0.35}
              />
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r={3.5}
                fill="var(--a-surface-2)"
                stroke="var(--a-chart-sky)"
                strokeWidth={2}
              />
            </>
          ) : null}
        </svg>
        {activePoint && activeCoord ? (
          <div
            role="tooltip"
            data-chart-tooltip="trend"
            className="pointer-events-none absolute top-0 z-10 max-w-full rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 py-1 shadow-[var(--a-shadow-card)]"
            style={{ left: `${anchorPct}%`, transform: `translateX(${tooltipAlign})` }}
          >
            <p className="whitespace-nowrap text-[10px] text-a-fg-muted">
              {activePoint.label}
            </p>
            <p className="a-mono a-tabular whitespace-nowrap text-[length:var(--a-text-xs)] font-medium text-a-fg">
              {formatValue(activePoint.value)}
            </p>
            {activeDetail.length > 0 ? (
              <table className="mt-1 min-w-[9rem] border-t border-a-border-subtle pt-1 text-[10px]">
                <tbody>
                  {activeDetail.map((row) => (
                    <tr key={row.label}>
                      <td className="whitespace-nowrap pr-3 text-a-fg-muted">
                        {row.label}
                      </td>
                      <td className="a-mono a-tabular whitespace-nowrap text-right text-a-fg">
                        {row.value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        ) : null}
      </div>
      {ticks.length > 0 ? (
        <div className="flex justify-between gap-2 text-[10px] text-a-fg-subtle">
          {ticks.map((index) => (
            <span key={index} className="truncate">
              {points[index]?.label}
            </span>
          ))}
        </div>
      ) : null}
      <div className="sr-only" data-chart-table="trend">
        <table>
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Libellé</th>
            <th scope="col">Valeur</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point, index) => (
            <tr key={`${point.label}-${index}`}>
              <th scope="row">{point.label}</th>
              <td>{formatValue(point.value)}</td>
            </tr>
          ))}
        </tbody>
        </table>
      </div>
    </div>
  );
}

export type MultiTrendSeries = {
  id: string;
  label: string;
  values: number[];
};

export type MultiTrendChartProps = ChartStateProps & {
  labels: string[];
  series: MultiTrendSeries[];
  formatValue: (value: number) => string;
  ariaLabel: string;
  height?: number;
  className?: string;
  /** Index base 100 (first non-null point) — compare metrics of different scales. */
  normalize?: boolean;
  /** Tinted peak / trough bands computed from the series. */
  zones?: ChartZone[];
};

/** Multi-series crossing chart — role palette per series, shared keyboard cursor. */
export function MultiTrendChart({
  labels,
  series,
  formatValue,
  ariaLabel,
  height = 220,
  className,
  normalize = false,
  zones = [],
  state = "ready",
  emptyLabel,
  errorLabel,
  unavailableLabel,
}: MultiTrendChartProps) {
  const [containerRef, width] = useMeasuredWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const display = useMemo(
    () =>
      series.map((row, rowIndex) => {
        const base = row.values.find((value) => value > 0) ?? 0;
        return {
          ...row,
          color: seriesColor(rowIndex),
          displayValues: normalize
            ? row.values.map((value) => (base > 0 ? (value / base) * 100 : 0))
            : row.values,
        };
      }),
    [series, normalize],
  );
  const max = useMemo(
    () =>
      niceMax(
        Math.max(1, ...display.flatMap((row) => row.displayValues), 0) *
          (normalize ? 1.05 : 1),
      ),
    [display, normalize],
  );
  const ticks = useMemo(() => tickIndexes(labels.length, 6), [labels.length]);

  if (state !== "ready") {
    return (
      <ChartStateNotice
        state={state}
        ariaLabel={ariaLabel}
        height={height}
        label={stateLabel(state, { emptyLabel, errorLabel, unavailableLabel })}
        className={className}
      />
    );
  }
  if (labels.length === 0 || series.length === 0) {
    return (
      <ChartStateNotice
        state="empty"
        ariaLabel={ariaLabel}
        height={height}
        label={emptyLabel}
        className={className}
      />
    );
  }

  const pad = { top: 14, right: 10, bottom: 10, left: 10 };
  const innerWidth = Math.max(10, width - pad.left - pad.right);
  const innerHeight = Math.max(10, height - pad.top - pad.bottom);
  const step = labels.length > 1 ? innerWidth / (labels.length - 1) : 0;

  const paths = display.map((row) => ({
    ...row,
    coords: row.displayValues.map((value, index) => ({
      x: pad.left + index * step,
      y: pad.top + (1 - value / max) * innerHeight,
    })),
    path: smoothPath(
      row.displayValues.map((value, index) => ({
        x: pad.left + index * step,
        y: pad.top + (1 - value / max) * innerHeight,
      })),
      pad.top,
      pad.top + innerHeight,
    ),
  }));

  const activeX = active != null ? pad.left + active * step : null;

  const handleMove = (event: MouseEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || labels.length === 0) return;
    const x = event.clientX - rect.left - pad.left;
    const ratio = innerWidth > 0 ? x / innerWidth : 0;
    setActive(
      Math.min(labels.length - 1, Math.max(0, Math.round(ratio * (labels.length - 1)))),
    );
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (labels.length === 0) return;
    if (event.key === "Escape") {
      setActive(null);
      return;
    }
    let next: number | null = active;
    if (event.key === "ArrowRight") {
      next = Math.min(labels.length - 1, active == null ? 0 : active + 1);
    } else if (event.key === "ArrowLeft") {
      next = Math.max(0, active == null ? labels.length - 1 : active - 1);
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = labels.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    setActive(next);
  };

  const anchorPct =
    activeX != null ? Math.max(0, Math.min(100, (activeX / Math.max(1, width)) * 100)) : 0;
  const tooltipAlign = anchorPct < 24 ? "0%" : anchorPct > 76 ? "-100%" : "-50%";

  return (
    <div className={cn("min-w-0 max-w-full overflow-hidden space-y-2", className)}>
      <div
        ref={containerRef}
        role="group"
        tabIndex={0}
        aria-label={ariaLabel}
        data-chart-root="multi-trend"
        className="relative w-full select-none overflow-hidden rounded-[var(--a-radius-sm)]"
        style={{ height }}
        onMouseMove={handleMove}
        onMouseLeave={() => setActive(null)}
        onKeyDown={handleKeyDown}
      >
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          className="block"
        >
          <title>{ariaLabel}</title>
          {[0.2, 0.4, 0.6, 0.8].map((ratio) => (
            <line
              key={ratio}
              x1={pad.left}
              x2={width - pad.right}
              y1={pad.top + innerHeight * ratio}
              y2={pad.top + innerHeight * ratio}
              stroke="currentColor"
              strokeDasharray="2 7"
              className="text-a-fg"
              opacity={0.07}
            />
          ))}
          <line
            x1={pad.left}
            x2={width - pad.right}
            y1={pad.top + innerHeight}
            y2={pad.top + innerHeight}
            stroke="currentColor"
            className="text-a-border-strong"
            opacity={0.6}
          />
          <ZoneBands
            zones={zones}
            count={labels.length}
            left={pad.left}
            right={width - pad.right}
            step={step}
            top={pad.top}
            height={innerHeight}
            sampleWidth={innerWidth}
          />
          {paths.map((row) =>
            row.path ? (
              <path
                key={row.id}
                d={row.path}
                fill="none"
                stroke={row.color}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null,
          )}
          {activeX != null ? (
            <line
              x1={activeX}
              x2={activeX}
              y1={pad.top}
              y2={pad.top + innerHeight}
              stroke="currentColor"
              className="text-a-fg-muted"
              opacity={0.35}
            />
          ) : null}
          {paths.map((row) =>
            active != null && row.coords[active] ? (
              <circle
                key={`${row.id}-dot`}
                cx={row.coords[active].x}
                cy={row.coords[active].y}
                r={3}
                fill="var(--a-surface-2)"
                stroke={row.color}
                strokeWidth={2}
              />
            ) : null,
          )}
        </svg>
        {active != null && labels[active] ? (
          <div
            role="tooltip"
            data-chart-tooltip="multi-trend"
            className="pointer-events-none absolute top-0 z-10 max-w-full rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 py-1 shadow-[var(--a-shadow-card)]"
            style={{ left: `${anchorPct}%`, transform: `translateX(${tooltipAlign})` }}
          >
            <p className="whitespace-nowrap text-[10px] text-a-fg-muted">
              {labels[active]}
            </p>
            {series.map((row, rowIndex) => (
              <p
                key={row.id}
                className="a-mono a-tabular whitespace-nowrap text-[10px] text-a-fg"
              >
                <span
                  aria-hidden
                  className="mr-1 inline-block size-1.5 rounded-full"
                  style={{ background: seriesColor(rowIndex) }}
                />
                {row.label} · {formatValue(row.values[active] ?? 0)}
              </p>
            ))}
          </div>
        ) : null}
      </div>
      <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1" aria-label="Légende">
        {series.map((row, rowIndex) => (
          <li
            key={row.id}
            className="flex min-w-0 items-center gap-1.5 text-[10px] text-a-fg-muted"
          >
            <span
              aria-hidden
              className="inline-block size-1.5 shrink-0 rounded-full"
              style={{ background: seriesColor(rowIndex) }}
            />
            <span className="min-w-0 truncate">{row.label}</span>
          </li>
        ))}
      </ul>
      {ticks.length > 0 ? (
        <div className="flex justify-between gap-2 text-[10px] text-a-fg-subtle">
          {ticks.map((index) => (
            <span key={index} className="truncate">
              {labels[index]}
            </span>
          ))}
        </div>
      ) : null}
      <div className="sr-only" data-chart-table="multi-trend">
        <table>
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Libellé</th>
            {series.map((row) => (
              <th key={row.id} scope="col">
                {row.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, index) => (
            <tr key={`${label}-${index}`}>
              <th scope="row">{label}</th>
              {series.map((row) => (
                <td key={row.id}>{formatValue(row.values[index] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
        </table>
      </div>
    </div>
  );
}

export type BarListProps = ChartStateProps & {
  items: BarItem[];
  formatValue: (value: number) => string;
  ariaLabel: string;
  className?: string;
};

/** Horizontal bars — one-shot 240 ms grow, value right-aligned mono. */
export function BarList({
  items,
  formatValue,
  ariaLabel,
  className,
  emptyLabel,
  state = "ready",
  errorLabel,
  unavailableLabel,
}: BarListProps) {
  if (state !== "ready") {
    return (
      <ChartStateNotice
        state={state}
        ariaLabel={ariaLabel}
        label={stateLabel(state, { emptyLabel, errorLabel, unavailableLabel })}
        className={className}
      />
    );
  }
  const max = Math.max(1, ...items.map((item) => item.value));
  if (items.length === 0) {
    return emptyLabel ? (
      <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
        {emptyLabel}
      </p>
    ) : null;
  }
  return (
    <ul
      className={cn("min-w-0 max-w-full space-y-2.5 overflow-hidden", className)}
      aria-label={ariaLabel}
      data-chart-root="bar-list"
    >
      {items.map((item, index) => (
        <li
          key={`${item.label}-${index}`}
          className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto] items-center gap-3"
        >
          <span
            className="truncate text-[length:var(--a-text-xs)] text-a-fg-muted"
            title={item.hint ?? item.label}
          >
            {item.label}
          </span>
          <span className="relative block h-2 overflow-hidden rounded-full bg-a-surface-3">
            <span
              className="a-chart-bar block h-full rounded-full bg-a-accent"
              style={{
                width: `${Math.max(2, (item.value / max) * 100)}%`,
                animationDelay: `${Math.min(index * 20, 120)}ms`,
              }}
            />
          </span>
          <span className="a-mono a-tabular text-right text-[length:var(--a-text-xs)] font-medium text-a-fg">
            {formatValue(item.value)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export type DonutChartProps = ChartStateProps & {
  items: DonutItem[];
  formatValue: (value: number) => string;
  ariaLabel: string;
  centerLabel?: string;
  size?: number;
  className?: string;
};

export function DonutChart({
  items,
  formatValue,
  ariaLabel,
  centerLabel,
  size = 132,
  className,
  emptyLabel,
  state = "ready",
  errorLabel,
  unavailableLabel,
}: DonutChartProps) {
  if (state !== "ready") {
    return (
      <ChartStateNotice
        state={state}
        ariaLabel={ariaLabel}
        height={size}
        label={stateLabel(state, { emptyLabel, errorLabel, unavailableLabel })}
        className={className}
      />
    );
  }
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) {
    return emptyLabel ? (
      <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
        {emptyLabel}
      </p>
    ) : null;
  }
  const stroke = 13;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div
      className={cn(
        "flex min-w-0 max-w-full flex-wrap items-center gap-5 overflow-hidden",
        className,
      )}
      data-chart-root="donut"
    >
      <svg
        width={size}
        height={size}
        role="img"
        aria-label={ariaLabel}
        className="a-chart-donut shrink-0"
      >
        <title>{ariaLabel}</title>
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {items.map((item, index) => {
            const length = (item.value / total) * circumference;
            const dash = Math.max(0, length - 2);
            const circle = (
              <circle
                key={`${item.label}-${index}`}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seriesColor(index)}
                strokeWidth={stroke}
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              />
            );
            offset += length;
            return circle;
          })}
        </g>
        {centerLabel ? (
          <text
            x={size / 2}
            y={size / 2}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-a-fg"
            style={{ fontSize: 11, fontWeight: 500 }}
          >
            {centerLabel}
          </text>
        ) : null}
      </svg>
      <ul className="min-w-[8rem] flex-1 space-y-1.5">
        {items.map((item, index) => (
          <li
            key={`${item.label}-${index}`}
            className="flex items-center gap-2 text-[length:var(--a-text-xs)]"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                background: seriesColor(index),
              }}
            />
            <span className="min-w-0 flex-1 truncate text-a-fg-muted">
              {item.label}
            </span>
            <span className="a-mono a-tabular shrink-0 text-a-fg">
              {formatValue(item.value)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export type GaugeChartProps = ChartStateProps & {
  value: number | null;
  label?: string;
  ariaLabel: string;
  formatValue?: (value: number) => string;
  size?: number;
  className?: string;
  /** Threshold coloring — success / warning / danger. */
  tone?: ChartTone;
};

/** Semicircular gauge — capped 0–100, single accent, fade-in, "—" when null. */
export function GaugeChart({
  value,
  label,
  ariaLabel,
  formatValue,
  size = 160,
  className,
  tone = "accent",
  state = "ready",
  emptyLabel,
  errorLabel,
  unavailableLabel,
}: GaugeChartProps) {
  const pctTarget =
    value == null || !Number.isFinite(value)
      ? 0
      : Math.max(0, Math.min(100, value));
  const pct = useCountUp(pctTarget);
  if (state !== "ready") {
    return (
      <ChartStateNotice
        state={state}
        ariaLabel={ariaLabel}
        label={stateLabel(state, { emptyLabel, errorLabel, unavailableLabel })}
        className={className}
      />
    );
  }
  const hasValue = value != null && Number.isFinite(value);
  const stroke = 12;
  const radius = (size - stroke) / 2;
  const center = size / 2;
  const path = `M ${center - radius} ${center} A ${radius} ${radius} 0 0 1 ${center + radius} ${center}`;
  return (
    <div
      className={cn("flex max-w-full flex-col items-center", className)}
      style={{ width: size }}
      data-chart-root="gauge"
    >
      <svg
        width={size}
        height={size / 2 + 12}
        viewBox={`0 0 ${size} ${size / 2 + 12}`}
        role="img"
        aria-label={ariaLabel}
        className="a-chart-donut block max-w-full"
      >
        <title>{ariaLabel}</title>
        <path
          d={path}
          fill="none"
          stroke="var(--a-surface-3)"
          strokeWidth={stroke}
          strokeLinecap="round"
        />
        {hasValue ? (
          <path
            d={path}
            fill="none"
            stroke={TONE_VAR[tone]}
            strokeWidth={stroke}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${pct} 100`}
          />
        ) : null}
      </svg>
      <div className="-mt-6 flex flex-col items-center text-center">
        <span className="a-num-dotted a-tabular text-[length:var(--a-text-lg)] font-semibold text-a-fg">
          {hasValue ? (formatValue ? formatValue(pct) : `${Math.round(pct)} %`) : "—"}
        </span>
        {label ? (
          <span className="text-[10px] text-a-fg-muted">{label}</span>
        ) : null}
      </div>
    </div>
  );
}

export type ColumnChartProps = ChartStateProps & {
  points: ChartPoint[];
  formatValue: (value: number) => string;
  ariaLabel: string;
  height?: number;
  className?: string;
  /** Dents de scie: hausses très claires, baisses très foncées. */
  contrast?: boolean;
};

/** Vertical columns — one-shot 240 ms rise, keyboard cursor, bounded tooltip. */
export function ColumnChart({
  points,
  formatValue,
  ariaLabel,
  height = 168,
  className,
  emptyLabel,
  contrast = false,
  state = "ready",
  errorLabel,
  unavailableLabel,
}: ColumnChartProps) {
  const [active, setActive] = useState<number | null>(null);
  if (state !== "ready") {
    return (
      <ChartStateNotice
        state={state}
        ariaLabel={ariaLabel}
        height={height}
        label={stateLabel(state, { emptyLabel, errorLabel, unavailableLabel })}
        className={className}
      />
    );
  }
  if (points.length === 0) {
    return (
      <ChartStateNotice
        state="empty"
        ariaLabel={ariaLabel}
        height={height}
        label={emptyLabel}
        className={className}
      />
    );
  }
  const max = Math.max(1, ...points.map((point) => point.value));
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      setActive(null);
      return;
    }
    let next: number | null = active;
    if (event.key === "ArrowRight") {
      next = Math.min(points.length - 1, active == null ? 0 : active + 1);
    } else if (event.key === "ArrowLeft") {
      next = Math.max(0, active == null ? points.length - 1 : active - 1);
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = points.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    setActive(next);
  };
  const activePoint = active != null ? points[active] : null;
  const anchorPct =
    active != null ? Math.max(0, Math.min(100, ((active + 0.5) / points.length) * 100)) : 0;
  const tooltipAlign = anchorPct < 22 ? "0%" : anchorPct > 78 ? "-100%" : "-50%";
  return (
    <div className={cn("min-w-0 max-w-full overflow-hidden space-y-2", className)}>
      <div
        role="group"
        tabIndex={0}
        aria-label={ariaLabel}
        data-chart-root="columns"
        className="relative flex w-full items-end gap-1 overflow-hidden rounded-[var(--a-radius-sm)]"
        style={{ height }}
        onMouseLeave={() => setActive(null)}
        onKeyDown={handleKeyDown}
      >
        {points.map((point, index) => (
          <div
            key={`${point.label}-${index}`}
            className="flex h-full min-w-0 flex-1 flex-col justify-end"
            onMouseEnter={() => setActive(index)}
          >
            <span
              className="a-chart-column block w-full rounded-t-[2px]"
              style={{
                height: `${Math.max(1.5, (point.value / max) * 100)}%`,
                animationDelay: `${Math.min(index * 12, 120)}ms`,
                backgroundColor: point.tone
                  ? TONE_VAR[point.tone]
                  : contrast
                    ? index > 0 && point.value < points[index - 1].value
                      ? "var(--a-chart-sky-deep)"
                      : "var(--a-chart-sky)"
                    : TONE_VAR.accent,
              }}
            />
          </div>
        ))}
        {activePoint ? (
          <div
            role="tooltip"
            data-chart-tooltip="columns"
            className="pointer-events-none absolute top-0 z-10 max-w-full rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 py-1 shadow-[var(--a-shadow-card)]"
            style={{ left: `${anchorPct}%`, transform: `translateX(${tooltipAlign})` }}
          >
            <p className="whitespace-nowrap text-[10px] text-a-fg-muted">
              {activePoint.label}
            </p>
            <p className="a-mono a-tabular whitespace-nowrap text-[length:var(--a-text-xs)] font-medium text-a-fg">
              {formatValue(activePoint.value)}
            </p>
          </div>
        ) : null}
      </div>
      <div className="flex justify-between gap-2 text-[10px] text-a-fg-subtle">
        <span className="truncate">{points[0]?.label}</span>
        <span className="truncate">
          {points[Math.floor((points.length - 1) / 2)]?.label}
        </span>
        <span className="truncate">{points[points.length - 1]?.label}</span>
      </div>
      <div className="sr-only" data-chart-table="columns">
        <table>
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Libellé</th>
            <th scope="col">Valeur</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point, index) => (
            <tr key={`${point.label}-${index}`}>
              <th scope="row">{point.label}</th>
              <td>{formatValue(point.value)}</td>
            </tr>
          ))}
        </tbody>
        </table>
      </div>
    </div>
  );
}

export type HeatCell = { weekday: number; hour: number; count: number };

export type HeatmapChartProps = ChartStateProps & {
  cells: HeatCell[];
  weekdayLabels: string[];
  ariaLabel: string;
  className?: string;
};

/** Weekday × hour intensity grid — fluid at every width, no inner scroll. */
export function HeatmapChart({
  cells,
  weekdayLabels,
  ariaLabel,
  className,
  emptyLabel,
  state = "ready",
  errorLabel,
  unavailableLabel,
}: HeatmapChartProps) {
  if (state !== "ready") {
    return (
      <ChartStateNotice
        state={state}
        ariaLabel={ariaLabel}
        label={stateLabel(state, { emptyLabel, errorLabel, unavailableLabel })}
        className={className}
      />
    );
  }
  if (cells.length === 0) {
    return (
      <ChartStateNotice
        state="empty"
        ariaLabel={ariaLabel}
        label={emptyLabel}
        className={className}
      />
    );
  }
  const max = Math.max(1, ...cells.map((cell) => cell.count));
  const lookup = new Map(
    cells.map((cell) => [`${cell.weekday}:${cell.hour}`, cell.count]),
  );
  const hours = Array.from({ length: 24 }, (_, hour) => hour);
  return (
    <div
      className={cn("min-w-0 max-w-full overflow-hidden", className)}
      data-chart-root="heatmap"
    >
      <div
        className="min-w-0 w-full"
        role="img"
        aria-label={ariaLabel}
      >
        <div
          className="grid items-center gap-[2px]"
          style={{ gridTemplateColumns: "2.25rem repeat(24, minmax(0, 1fr))" }}
        >
          <span />
          {hours.map((hour) => (
            <span
              key={hour}
              className="overflow-hidden text-center text-[9px] leading-none text-a-fg-subtle"
            >
              {hour % 6 === 0 ? `${hour}h` : ""}
            </span>
          ))}
          {weekdayLabels.map((label, index) => (
            <Fragment key={label}>
              <span className="pr-1 text-right text-[9px] text-a-fg-subtle">
                {label}
              </span>
              {hours.map((hour) => {
                const count = lookup.get(`${index + 1}:${hour}`) ?? 0;
                const ratio = count / max;
                return (
                  <span
                    key={hour}
                    title={`${label} ${hour}:00 · ${count}`}
                    className="block h-3.5 rounded-[2px]"
                    style={{
                      backgroundColor: count
                        ? "var(--a-accent)"
                        : "var(--a-surface-3)",
                      opacity: count ? 0.18 + ratio * 0.82 : 1,
                    }}
                  />
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

export type SparklineProps = {
  values: number[];
  ariaLabel: string;
  className?: string;
  width?: number;
  height?: number;
};

/** Micro trend used by module stats strips. */
export function Sparkline({
  values,
  ariaLabel,
  className,
  width = 96,
  height = 28,
}: SparklineProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `a-spark-${uid}`;
  if (values.length === 0) {
    return (
      <span
        role="img"
        aria-label={ariaLabel}
        className={cn(
          "inline-flex items-center text-[10px] text-a-fg-subtle",
          className,
        )}
      >
        —
      </span>
    );
  }
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (width - 4) / (values.length - 1) : 0;
  const coords = values.map((value, index) => ({
    x: 2 + index * step,
    y: height - 2 - (value / max) * (height - 4),
  }));
  const path = smoothPath(coords, 2, height - 2);
  const area =
    coords.length > 0
      ? `${path} L ${coords[coords.length - 1].x} ${height} L ${coords[0].x} ${height} Z`
      : "";
  const last = coords[coords.length - 1];
  return (
    <svg
      width={width}
      height={height}
      role="img"
      aria-label={ariaLabel}
      className={cn("block max-w-full overflow-hidden", className)}
    >
      <title>{ariaLabel}</title>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--a-chart-sky)" stopOpacity={0.3} />
          <stop offset="100%" stopColor="var(--a-chart-sky)" stopOpacity={0} />
        </linearGradient>
      </defs>
      {area ? <path d={area} fill={`url(#${gradId})`} /> : null}
      {path ? (
        <path
          d={path}
          fill="none"
          stroke="var(--a-chart-sky)"
          strokeWidth={1.5}
          strokeLinecap="round"
          pathLength={1}
          className="a-chart-line"
        />
      ) : null}
      {last ? (
        <circle
          cx={last.x}
          cy={last.y}
          r={2}
          fill="var(--a-chart-sky)"
          stroke="var(--a-surface-2)"
          strokeWidth={1}
        />
      ) : null}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Radar (spider) — comparative multi-axis profile                     */
/* ------------------------------------------------------------------ */

export type RadarAxis = { label: string; max?: number };
export type RadarSeries = {
  id: string;
  label: string;
  values: number[];
};

export type RadarChartProps = ChartStateProps & {
  axes: RadarAxis[];
  series: RadarSeries[];
  ariaLabel: string;
  size?: number;
  formatValue?: (value: number) => string;
  className?: string;
};

/** Spider chart — role palette per series, each axis has its own scale. */
export function RadarChart({
  axes,
  series,
  ariaLabel,
  size = 264,
  formatValue,
  className,
  emptyLabel,
  state = "ready",
  errorLabel,
  unavailableLabel,
}: RadarChartProps) {
  if (state !== "ready") {
    return (
      <ChartStateNotice
        state={state}
        ariaLabel={ariaLabel}
        label={stateLabel(state, { emptyLabel, errorLabel, unavailableLabel })}
        className={className}
      />
    );
  }
  const count = axes.length;
  if (count < 3 || series.length === 0 || series.every((row) => row.values.every((value) => !value))) {
    return (
      <ChartStateNotice
        state="empty"
        ariaLabel={ariaLabel}
        label={emptyLabel}
        className={className}
      />
    );
  }
  const center = size / 2;
  const radius = size / 2 - 42;
  const angleAt = (index: number) => -Math.PI / 2 + (2 * Math.PI * index) / count;
  const axisMax = axes.map((axis, index) => {
    if (axis.max != null && axis.max > 0) return axis.max;
    const best = Math.max(
      0,
      ...series.map((row) => row.values[index] ?? 0),
    );
    return best > 0 ? best : 1;
  });
  const pointAt = (index: number, ratio: number) => {
    const angle = angleAt(index);
    const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
    return {
      x: center + Math.cos(angle) * radius * clamped,
      y: center + Math.sin(angle) * radius * clamped,
    };
  };
  const ringLevels = [0.25, 0.5, 0.75, 1];
  const ringPoints = (ratio: number) =>
    axes
      .map((_, index) => {
        const point = pointAt(index, ratio);
        return `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
      })
      .join(" ");

  return (
    <div
      className={cn("min-w-0 max-w-full overflow-hidden space-y-2", className)}
      data-chart-root="radar"
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={ariaLabel}
        className="mx-auto block h-auto max-w-full"
      >
        <title>{ariaLabel}</title>
        {ringLevels.map((ratio) => (
          <polygon
            key={ratio}
            points={ringPoints(ratio)}
            fill={ratio === 1 ? "var(--a-surface-2)" : "none"}
            stroke="currentColor"
            className="text-a-fg"
            strokeWidth={1}
            opacity={ratio === 1 ? 0.35 : 0.12}
          />
        ))}
        {axes.map((axis, index) => {
          const edge = pointAt(index, 1);
          const labelPoint = {
            x: center + Math.cos(angleAt(index)) * (radius + 16),
            y: center + Math.sin(angleAt(index)) * (radius + 16),
          };
          const cos = Math.cos(angleAt(index));
          const anchor =
            cos > 0.3 ? "start" : cos < -0.3 ? "end" : "middle";
          return (
            <g key={`${axis.label}-${index}`}>
              <line
                x1={center}
                y1={center}
                x2={edge.x}
                y2={edge.y}
                stroke="currentColor"
                className="text-a-fg"
                opacity={0.12}
              />
              <text
                x={labelPoint.x}
                y={labelPoint.y}
                textAnchor={anchor}
                dominantBaseline="central"
                className="fill-a-fg-muted"
                style={{ fontSize: 9.5 }}
              >
                {axis.label.length > 16
                  ? `${axis.label.slice(0, 15)}…`
                  : axis.label}
              </text>
            </g>
          );
        })}
        {series.map((row, rowIndex) => {
          const color = seriesColor(rowIndex);
          const coords = axes.map((_, index) =>
            pointAt(index, (row.values[index] ?? 0) / axisMax[index]),
          );
          const polygon = coords
            .map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`)
            .join(" ");
          return (
            <g key={row.id}>
              <polygon
                points={polygon}
                fill={color}
                fillOpacity={0.14}
                stroke={color}
                strokeWidth={1.75}
                strokeLinejoin="round"
                className="a-chart-area"
              />
              {coords.map((point, index) => (
                <circle
                  key={index}
                  cx={point.x}
                  cy={point.y}
                  r={2.4}
                  fill="var(--a-surface-2)"
                  stroke={color}
                  strokeWidth={1.6}
                >
                  <title>
                    {`${row.label} · ${axes[index].label} : ${
                      formatValue
                        ? formatValue(row.values[index] ?? 0)
                        : (row.values[index] ?? 0)
                    }`}
                  </title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <ul
        className="flex min-w-0 flex-wrap justify-center gap-x-4 gap-y-1"
        aria-label="Légende"
      >
        {series.map((row, rowIndex) => (
          <li
            key={row.id}
            className="flex min-w-0 items-center gap-1.5 text-[10px] text-a-fg-muted"
          >
            <span
              aria-hidden
              className="inline-block size-2 shrink-0 rounded-[2px]"
              style={{ background: seriesColor(rowIndex) }}
            />
            <span className="min-w-0 truncate">{row.label}</span>
          </li>
        ))}
      </ul>
      <div className="sr-only" data-chart-table="radar">
        <table>
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Axe</th>
            {series.map((row) => (
              <th key={row.id} scope="col">
                {row.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {axes.map((axis, index) => (
            <tr key={`${axis.label}-${index}`}>
              <th scope="row">{axis.label}</th>
              {series.map((row) => (
                <td key={row.id}>
                  {formatValue
                    ? formatValue(row.values[index] ?? 0)
                    : (row.values[index] ?? 0)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Comparative bars — current vs reference with delta %                */
/* ------------------------------------------------------------------ */

export type ComparativeItem = {
  label: string;
  current: number;
  reference: number;
  format: (value: number) => string;
  /** Lower is better (e.g. overdue amounts, cancellations). */
  invert?: boolean;
  hint?: string;
};

export type ComparativeBarsProps = ChartStateProps & {
  items: ComparativeItem[];
  ariaLabel: string;
  className?: string;
  currentLabel?: string;
  referenceLabel?: string;
};

function comparativeDelta(current: number, reference: number): number | null {
  if (!Number.isFinite(reference) || reference <= 0) return null;
  return Math.round(((current - reference) / reference) * 1000) / 10;
}

/** Paired horizontal bars: current period vs reference, locale-aware delta %. */
export function ComparativeBars({
  items,
  ariaLabel,
  className,
  currentLabel = "Période actuelle",
  referenceLabel = "Période précédente",
  emptyLabel,
  state = "ready",
  errorLabel,
  unavailableLabel,
}: ComparativeBarsProps) {
  const { locale, t } = useUiT();
  if (state !== "ready") {
    return (
      <ChartStateNotice
        state={state}
        ariaLabel={ariaLabel}
        label={stateLabel(state, { emptyLabel, errorLabel, unavailableLabel })}
        className={className}
      />
    );
  }
  if (items.length === 0) {
    return emptyLabel ? (
      <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
        {emptyLabel}
      </p>
    ) : null;
  }
  const localeTag = intlLocale(locale);
  const max = Math.max(
    1,
    ...items.flatMap((item) => [item.current, item.reference]),
  );
  return (
    <div
      className={cn("min-w-0 max-w-full overflow-hidden space-y-3", className)}
      data-chart-root="comparative"
    >
      <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1" aria-label="Légende">
        <li className="flex items-center gap-1.5 text-[10px] text-a-fg-muted">
          <span aria-hidden className="inline-block h-2 w-3 rounded-[2px] bg-a-accent" />
          {t(currentLabel)}
        </li>
        <li className="flex items-center gap-1.5 text-[10px] text-a-fg-muted">
          <span
            aria-hidden
            className="inline-block h-2 w-3 rounded-[2px] bg-a-fg-subtle"
            style={{ opacity: 0.45 }}
          />
          {t(referenceLabel)}
        </li>
      </ul>
      <ul className={cn("space-y-3")} aria-label={ariaLabel}>
        {items.map((item, index) => {
          const delta = comparativeDelta(item.current, item.reference);
          const tone =
            delta == null || delta === 0
              ? "neutral"
              : item.invert
                ? delta < 0
                  ? "success"
                  : "danger"
                : delta > 0
                  ? "success"
                  : "danger";
          const toneClass =
            tone === "success"
              ? "text-a-success-fg"
              : tone === "danger"
                ? "text-a-danger-fg"
                : "text-a-fg-muted";
          const deltaText =
            delta == null
              ? "—"
              : `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(delta).toLocaleString(localeTag, { maximumFractionDigits: 1 })} %`;
          return (
            <li
              key={`${item.label}-${index}`}
              className="rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 p-2.5"
              title={item.hint}
            >
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="truncate text-[length:var(--a-text-xs)] font-medium text-a-fg">
                  {item.label}
                </span>
                <span
                  className={cn(
                    "a-mono a-tabular shrink-0 text-[length:var(--a-text-xs)] font-semibold",
                    toneClass,
                  )}
                  aria-label={`${t("Écart")} ${deltaText}`}
                >
                  {deltaText}
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-14 shrink-0 text-[10px] text-a-fg-subtle">
                    {t("Actuel")}
                  </span>
                  <span className="relative block h-2 flex-1 overflow-hidden rounded-full bg-a-surface-3">
                    <span
                      className="a-chart-bar block h-full rounded-full"
                      style={{
                        width: `${Math.max(1.5, (item.current / max) * 100)}%`,
                        background: "var(--a-accent)",
                        animationDelay: `${Math.min(index * 20, 120)}ms`,
                      }}
                    />
                  </span>
                  <span className="a-mono a-tabular w-24 shrink-0 text-right text-[10px] text-a-fg">
                    {item.format(item.current)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-14 shrink-0 text-[10px] text-a-fg-subtle">
                    {t("Réf.")}
                  </span>
                  <span className="relative block h-2 flex-1 overflow-hidden rounded-full bg-a-surface-3">
                    <span
                      className="block h-full rounded-full bg-a-fg-subtle"
                      style={{
                        width: `${Math.max(1.5, (item.reference / max) * 100)}%`,
                        opacity: 0.4,
                      }}
                    />
                  </span>
                  <span className="a-mono a-tabular w-24 shrink-0 text-right text-[10px] text-a-fg-muted">
                    {item.format(item.reference)}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Circular KPI — full ring radial gauge                               */
/* ------------------------------------------------------------------ */

export type CircularKpiProps = ChartStateProps & {
  label: string;
  display: string;
  /** 0–100 (clamped). Null renders an empty ring with "—". */
  value: number | null;
  hint?: string;
  tone?: ChartTone;
  size?: number;
  ariaLabel: string;
  className?: string;
};

/** Full-circle radial KPI — rate / share / completion with center value. */
export function CircularKpi({
  label,
  display,
  value,
  hint,
  tone = "accent",
  size = 118,
  ariaLabel,
  className,
  state = "ready",
  emptyLabel,
  errorLabel,
  unavailableLabel,
}: CircularKpiProps) {
  const pctTarget =
    value == null || !Number.isFinite(value)
      ? 0
      : Math.max(0, Math.min(100, value));
  const pct = useCountUp(pctTarget);
  const shownDisplay = useCountUpDisplay(display);
  if (state !== "ready") {
    return (
      <ChartStateNotice
        state={state}
        ariaLabel={ariaLabel}
        label={stateLabel(state, { emptyLabel, errorLabel, unavailableLabel })}
        className={className}
      />
    );
  }
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const center = size / 2;
  const hasValue = value != null && Number.isFinite(value);
  const displayFontSize =
    display.length > 14 ? 10 : display.length > 10 ? 12 : 14;
  return (
    <div
      className={cn(
        "flex min-w-0 max-w-full flex-col items-center overflow-hidden rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 p-3 text-center",
        className,
      )}
      data-chart-root="circular-kpi"
    >
      <div
        className="relative w-full"
        style={{ maxWidth: size, aspectRatio: "1 / 1" }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={ariaLabel}
          className="a-chart-donut a-tabular block h-full w-full"
        >
          <title>{ariaLabel}</title>
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="var(--a-surface-3)"
            strokeWidth={stroke}
          />
          {hasValue ? (
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={TONE_VAR[tone]}
              strokeWidth={stroke}
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${pct <= 0 ? 0 : Math.max(0.5, pct)} 100`}
              transform={`rotate(-90 ${center} ${center})`}
            />
          ) : null}
          <text
            x={center}
            y={center}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-a-fg"
            style={{
              fontFamily: "var(--font-mono), ui-monospace, Menlo, Consolas, monospace",
              fontSize: displayFontSize,
              fontWeight: 600,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {shownDisplay}
          </text>
          {hasValue ? (
            <text
              x={center}
              y={center + 16}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-a-fg-subtle"
              style={{
                fontFamily: "var(--font-mono), ui-monospace, Menlo, Consolas, monospace",
                fontSize: 9,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {`${Math.round(pct)} %`}
            </text>
          ) : null}
        </svg>
      </div>
      <p className="mt-1.5 max-w-full break-words text-[11px] font-medium text-a-fg">{label}</p>
      {hint ? (
        <p className="mt-0.5 max-w-full break-words text-[10px] text-a-fg-subtle">{hint}</p>
      ) : null}
    </div>
  );
}

/** Legend for the tinted peak / trough bands drawn on trend charts. */
export function ZoneLegend({ className }: { className?: string }) {
  return (
    <ul
      className={cn("flex flex-wrap items-center gap-x-4 gap-y-1", className)}
      aria-label="Légende des zones"
    >
      <li className="flex items-center gap-1.5 text-[10px] text-a-fg-muted">
        <span
          aria-hidden
          className="inline-block h-2.5 w-3.5 rounded-[2px]"
          style={{
            background: "var(--a-success-soft)",
            borderTop: "2px solid var(--a-success)",
          }}
        />
        Zone de pointe
      </li>
      <li className="flex items-center gap-1.5 text-[10px] text-a-fg-muted">
        <span
          aria-hidden
          className="inline-block h-2.5 w-3.5 rounded-[2px]"
          style={{
            background: "var(--a-warning-soft)",
            borderTop: "2px solid var(--a-warning)",
          }}
        />
        Zone de creux
      </li>
    </ul>
  );
}

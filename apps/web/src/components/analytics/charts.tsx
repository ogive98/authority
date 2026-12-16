"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import type { MouseEvent, RefObject } from "react";
import { cn } from "@/lib/utils";

export type ChartTone = "accent" | "success" | "warning" | "danger";
export type ChartPoint = { label: string; value: number; tone?: ChartTone };
export type BarItem = { label: string; value: number; hint?: string };
export type DonutItem = { label: string; value: number };

const TONE_VAR: Record<ChartTone, string> = {
  accent: "var(--a-accent)",
  success: "var(--a-success)",
  warning: "var(--a-warning)",
  danger: "var(--a-danger)",
};

const DONUT_COLORS = [
  "var(--a-accent)",
  "var(--a-success)",
  "var(--a-warning)",
  "var(--a-fg-subtle)",
];

function niceMax(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(value)));
  const scaled = value / power;
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return step * power;
}

function useMeasuredWidth<T extends HTMLElement>(): [
  RefObject<T | null>,
  number,
] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next && next > 0) setWidth(next);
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

export type TrendChartProps = {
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

/** Single-series area/line chart — D294 accent, 240 ms draw-in. */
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
}: TrendChartProps) {
  const [containerRef, width] = useMeasuredWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");
  const areaGradId = `a-trend-area-${uid}`;
  const lineGradId = `a-trend-line-${uid}`;
  const pad = { top: 16, right: 8, bottom: 8, left: 8 };
  const innerWidth = Math.max(10, width - pad.left - pad.right);
  const innerHeight = Math.max(10, height - pad.top - pad.bottom);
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

  const ticks = tickIndexes(points.length);
  const activePoint = active !== null ? points[active] : null;
  const activeCoord = active !== null ? coords[active] : null;
  const activeDetail = active !== null && detail ? detail(active) : [];
  const referenceY =
    reference && max > 0
      ? pad.top +
        (1 - Math.min(1, Math.max(0, reference.value / max))) * innerHeight
      : null;

  return (
    <div className={cn("space-y-2", className)}>
      <div
        ref={containerRef}
        className="relative"
        style={{ height }}
        onMouseMove={handleMove}
        onMouseLeave={() => setActive(null)}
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
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 py-1 shadow-[var(--a-shadow-card)]"
            style={{ left: `${(activeCoord.x / width) * 100}%` }}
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
    </div>
  );
}

export type MultiTrendSeries = {
  id: string;
  label: string;
  tone: ChartTone;
  values: number[];
};

export type MultiTrendChartProps = {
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

/** Multi-series crossing chart — each metric keeps its own line, shared hover. */
export function MultiTrendChart({
  labels,
  series,
  formatValue,
  ariaLabel,
  height = 220,
  className,
  normalize = false,
  zones = [],
}: MultiTrendChartProps) {
  const [containerRef, width] = useMeasuredWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const pad = { top: 14, right: 10, bottom: 10, left: 10 };
  const innerWidth = Math.max(10, width - pad.left - pad.right);
  const innerHeight = Math.max(10, height - pad.top - pad.bottom);
  const step = labels.length > 1 ? innerWidth / (labels.length - 1) : 0;

  const display = useMemo(
    () =>
      series.map((row) => {
        const base = row.values.find((value) => value > 0) ?? 0;
        return {
          ...row,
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

  const ticks = useMemo(() => tickIndexes(labels.length, 6), [labels.length]);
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

  return (
    <div className={cn("space-y-2", className)}>
      <div
        ref={containerRef}
        className="relative w-full select-none"
        style={{ height }}
        onMouseMove={handleMove}
        onMouseLeave={() => setActive(null)}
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
                stroke={TONE_VAR[row.tone]}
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
                stroke={TONE_VAR[row.tone]}
                strokeWidth={2}
              />
            ) : null,
          )}
        </svg>
        {active != null && labels[active] ? (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 py-1 shadow-[var(--a-shadow-card)]"
            style={{
              left: `${((pad.left + active * step) / Math.max(1, width)) * 100}%`,
            }}
          >
            <p className="whitespace-nowrap text-[10px] text-a-fg-muted">
              {labels[active]}
            </p>
            {series.map((row) => (
              <p
                key={row.id}
                className="a-mono a-tabular whitespace-nowrap text-[10px] text-a-fg"
              >
                <span
                  aria-hidden
                  className="mr-1 inline-block size-1.5 rounded-full"
                  style={{ background: TONE_VAR[row.tone] }}
                />
                {row.label} · {formatValue(row.values[active] ?? 0)}
              </p>
            ))}
          </div>
        ) : null}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Légende">
        {series.map((row) => (
          <li
            key={row.id}
            className="flex items-center gap-1.5 text-[10px] text-a-fg-muted"
          >
            <span
              aria-hidden
              className="inline-block size-1.5 rounded-full"
              style={{ background: TONE_VAR[row.tone] }}
            />
            {row.label}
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
    </div>
  );
}

export type BarListProps = {
  items: BarItem[];
  formatValue: (value: number) => string;
  ariaLabel: string;
  className?: string;
  emptyLabel?: string;
};

/** Horizontal bars — one-shot 240 ms grow, value right-aligned mono. */
export function BarList({
  items,
  formatValue,
  ariaLabel,
  className,
  emptyLabel,
}: BarListProps) {
  const max = Math.max(1, ...items.map((item) => item.value));
  if (items.length === 0) {
    return emptyLabel ? (
      <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
        {emptyLabel}
      </p>
    ) : null;
  }
  return (
    <ul className={cn("space-y-2.5", className)} aria-label={ariaLabel}>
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

export type DonutChartProps = {
  items: DonutItem[];
  formatValue: (value: number) => string;
  ariaLabel: string;
  centerLabel?: string;
  size?: number;
  className?: string;
  emptyLabel?: string;
};

export function DonutChart({
  items,
  formatValue,
  ariaLabel,
  centerLabel,
  size = 132,
  className,
  emptyLabel,
}: DonutChartProps) {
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
    <div className={cn("flex flex-wrap items-center gap-5", className)}>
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
                stroke={DONUT_COLORS[index % DONUT_COLORS.length]}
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
                background: DONUT_COLORS[index % DONUT_COLORS.length],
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

export type GaugeChartProps = {
  value: number | null;
  label?: string;
  ariaLabel: string;
  formatValue?: (value: number) => string;
  size?: number;
  className?: string;
  /** Threshold coloring — success / warning / danger. */
  tone?: ChartTone;
};

/** Semicircular gauge — capped 0–100, single accent, fade-in. */
export function GaugeChart({
  value,
  label,
  ariaLabel,
  formatValue,
  size = 160,
  className,
  tone = "accent",
}: GaugeChartProps) {
  const pct =
    value == null || !Number.isFinite(value)
      ? 0
      : Math.max(0, Math.min(100, value));
  const stroke = 12;
  const radius = (size - stroke) / 2;
  const center = size / 2;
  const path = `M ${center - radius} ${center} A ${radius} ${radius} 0 0 1 ${center + radius} ${center}`;
  return (
    <div
      className={cn("flex flex-col items-center", className)}
      style={{ width: size }}
    >
      <svg
        width={size}
        height={size / 2 + 12}
        viewBox={`0 0 ${size} ${size / 2 + 12}`}
        role="img"
        aria-label={ariaLabel}
        className="a-chart-donut"
      >
        <title>{ariaLabel}</title>
        <path
          d={path}
          fill="none"
          stroke="var(--a-surface-3)"
          strokeWidth={stroke}
          strokeLinecap="round"
        />
        <path
          d={path}
          fill="none"
          stroke={TONE_VAR[tone]}
          strokeWidth={stroke}
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${pct} 100`}
        />
      </svg>
      <div className="-mt-6 flex flex-col items-center text-center">
        <span className="a-mono a-tabular text-[length:var(--a-text-lg)] font-semibold text-a-fg">
          {formatValue ? formatValue(pct) : `${pct} %`}
        </span>
        {label ? (
          <span className="text-[10px] text-a-fg-muted">{label}</span>
        ) : null}
      </div>
    </div>
  );
}

export type ColumnChartProps = {
  points: ChartPoint[];
  formatValue: (value: number) => string;
  ariaLabel: string;
  height?: number;
  className?: string;
  emptyLabel?: string;
  /** Dents de scie: hausses très claires, baisses très foncées. */
  contrast?: boolean;
};

/** Vertical columns — one-shot 240 ms rise, tooltip per column. */
export function ColumnChart({
  points,
  formatValue,
  ariaLabel,
  height = 168,
  className,
  emptyLabel,
  contrast = false,
}: ColumnChartProps) {
  if (points.length === 0) {
    return emptyLabel ? (
      <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
        {emptyLabel}
      </p>
    ) : null;
  }
  const max = Math.max(1, ...points.map((point) => point.value));
  return (
    <div className={cn("space-y-2", className)}>
      <div
        className="flex items-end gap-1"
        style={{ height }}
        role="img"
        aria-label={ariaLabel}
      >
        {points.map((point, index) => (
          <div
            key={`${point.label}-${index}`}
            className="flex h-full flex-1 flex-col justify-end"
            title={`${point.label} · ${formatValue(point.value)}`}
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
      </div>
      <div className="flex justify-between gap-2 text-[10px] text-a-fg-subtle">
        <span className="truncate">{points[0]?.label}</span>
        <span className="truncate">
          {points[Math.floor((points.length - 1) / 2)]?.label}
        </span>
        <span className="truncate">{points[points.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export type HeatCell = { weekday: number; hour: number; count: number };

export type HeatmapChartProps = {
  cells: HeatCell[];
  weekdayLabels: string[];
  ariaLabel: string;
  className?: string;
};

/** Weekday × hour intensity grid (deliveries completed). */
export function HeatmapChart({
  cells,
  weekdayLabels,
  ariaLabel,
  className,
}: HeatmapChartProps) {
  const max = Math.max(1, ...cells.map((cell) => cell.count));
  const lookup = new Map(
    cells.map((cell) => [`${cell.weekday}:${cell.hour}`, cell.count]),
  );
  const hours = Array.from({ length: 24 }, (_, hour) => hour);
  return (
    <div className={cn("overflow-x-auto", className)}>
      <div
        className="min-w-[34rem]"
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
              className="text-center text-[9px] text-a-fg-subtle"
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
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const coords = values.map((value, index) => ({
    x: index * step,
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
      className={cn("overflow-visible", className)}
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
  tone: ChartTone;
  values: number[];
};

export type RadarChartProps = {
  axes: RadarAxis[];
  series: RadarSeries[];
  ariaLabel: string;
  size?: number;
  formatValue?: (value: number) => string;
  className?: string;
  emptyLabel?: string;
};

/** Spider chart — each axis has its own scale (max or best series value). */
export function RadarChart({
  axes,
  series,
  ariaLabel,
  size = 264,
  formatValue,
  className,
  emptyLabel,
}: RadarChartProps) {
  const count = axes.length;
  if (count < 3 || series.length === 0 || series.every((row) => row.values.every((value) => !value))) {
    return emptyLabel ? (
      <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
        {emptyLabel}
      </p>
    ) : null;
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
    <div className={cn("space-y-2", className)}>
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
        {series.map((row) => {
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
                fill={TONE_VAR[row.tone]}
                fillOpacity={0.14}
                stroke={TONE_VAR[row.tone]}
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
                  stroke={TONE_VAR[row.tone]}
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
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1" aria-label="Légende">
        {series.map((row) => (
          <li
            key={row.id}
            className="flex items-center gap-1.5 text-[10px] text-a-fg-muted"
          >
            <span
              aria-hidden
              className="inline-block size-2 rounded-[2px]"
              style={{ background: TONE_VAR[row.tone] }}
            />
            {row.label}
          </li>
        ))}
      </ul>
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

export type ComparativeBarsProps = {
  items: ComparativeItem[];
  ariaLabel: string;
  className?: string;
  currentLabel?: string;
  referenceLabel?: string;
  emptyLabel?: string;
};

function comparativeDelta(current: number, reference: number): number | null {
  if (!Number.isFinite(reference) || reference <= 0) return null;
  return Math.round(((current - reference) / reference) * 1000) / 10;
}

/** Paired horizontal bars: current period vs reference, delta % on the right. */
export function ComparativeBars({
  items,
  ariaLabel,
  className,
  currentLabel = "Période actuelle",
  referenceLabel = "Période précédente",
  emptyLabel,
}: ComparativeBarsProps) {
  if (items.length === 0) {
    return emptyLabel ? (
      <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
        {emptyLabel}
      </p>
    ) : null;
  }
  const max = Math.max(
    1,
    ...items.flatMap((item) => [item.current, item.reference]),
  );
  return (
    <div className={cn("space-y-3", className)}>
      <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Légende">
        <li className="flex items-center gap-1.5 text-[10px] text-a-fg-muted">
          <span aria-hidden className="inline-block h-2 w-3 rounded-[2px] bg-a-accent" />
          {currentLabel}
        </li>
        <li className="flex items-center gap-1.5 text-[10px] text-a-fg-muted">
          <span
            aria-hidden
            className="inline-block h-2 w-3 rounded-[2px] bg-a-fg-subtle"
            style={{ opacity: 0.45 }}
          />
          {referenceLabel}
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
              ? "text-a-success"
              : tone === "danger"
                ? "text-a-danger"
                : "text-a-fg-muted";
          const deltaText =
            delta == null
              ? "—"
              : `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(delta).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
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
                  aria-label={`Écart ${deltaText}`}
                >
                  {deltaText}
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-14 shrink-0 text-[10px] text-a-fg-subtle">
                    Actuel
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
                    Réf.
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

export type CircularKpiProps = {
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
}: CircularKpiProps) {
  const pct =
    value == null || !Number.isFinite(value)
      ? 0
      : Math.max(0, Math.min(100, value));
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const center = size / 2;
  const hasValue = value != null && Number.isFinite(value);
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 p-3 text-center",
        className,
      )}
    >
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={ariaLabel}
          className="a-chart-donut block"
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
              strokeDasharray={`${Math.max(0.5, pct)} 100`}
              transform={`rotate(-90 ${center} ${center})`}
            />
          ) : null}
          <text
            x={center}
            y={center}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-a-fg"
            style={{ fontSize: 14, fontWeight: 600 }}
          >
            {display}
          </text>
          {hasValue ? (
            <text
              x={center}
              y={center + 16}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-a-fg-subtle"
              style={{ fontSize: 9 }}
            >
              {`${Math.round(pct)} %`}
            </text>
          ) : null}
        </svg>
      </div>
      <p className="mt-1.5 text-[11px] font-medium text-a-fg">{label}</p>
      {hint ? (
        <p className="mt-0.5 text-[10px] text-a-fg-subtle">{hint}</p>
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

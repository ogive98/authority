"use client";

import { Fuel } from "lucide-react";
import { useId } from "react";
import type { FleetCalibrationPoint } from "@/lib/fleet";
import { useUiT } from "@/lib/i18n/route-labels";
import { cn } from "@/lib/utils";

export type FuelGaugeInputProps = {
  percent: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  label: string;
  capacityL?: number | null;
  calibration?: FleetCalibrationPoint[] | null;
  thresholdPct?: number | null;
  hint?: string;
  className?: string;
};

function estimateLiters(
  percent: number,
  capacityL: number | null | undefined,
  calibration: FleetCalibrationPoint[] | null | undefined,
): number | null {
  const capacity =
    capacityL !== null && capacityL !== undefined && capacityL > 0
      ? capacityL
      : null;
  const points: FleetCalibrationPoint[] = [];
  if (capacity !== null) {
    points.push({ percent: 0, liters: 0 }, { percent: 100, liters: capacity });
  }
  points.push(...(calibration ?? []));
  if (points.length < 2) return null;
  const byPercent = new Map<number, number>();
  for (const point of points) byPercent.set(point.percent, point.liters);
  const sorted = [...byPercent.entries()]
    .map(([p, liters]) => ({ percent: p, liters }))
    .sort((a, b) => a.percent - b.percent);
  const value = Math.min(100, Math.max(0, percent));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (value <= first.percent) return first.liters;
  if (value >= last.percent) return last.liters;
  for (let index = 1; index < sorted.length; index += 1) {
    const left = sorted[index - 1];
    const right = sorted[index];
    if (value <= right.percent) {
      const span = right.percent - left.percent;
      const ratio = span === 0 ? 0 : (value - left.percent) / span;
      return Math.round((left.liters + (right.liters - left.liters) * ratio) * 10) / 10;
    }
  }
  return null;
}

function polar(radius: number, angle: number): { x: number; y: number } {
  const rad = (angle * Math.PI) / 180;
  return { x: 60 + radius * Math.cos(rad), y: 60 + radius * Math.sin(rad) };
}

const START_ANGLE = 135;
const SWEEP = 270;
const ARC_RADIUS = 44;
const arcStart = polar(ARC_RADIUS, START_ANGLE);
const arcEnd = polar(ARC_RADIUS, START_ANGLE + SWEEP);
const ARC_PATH = `M ${arcStart.x} ${arcStart.y} A ${ARC_RADIUS} ${ARC_RADIUS} 0 1 1 ${arcEnd.x} ${arcEnd.y}`;

const TICKS = [0, 25, 50, 75, 100].map((tick) => {
  const angle = START_ANGLE + (SWEEP * tick) / 100;
  return {
    tick,
    inner: polar(ARC_RADIUS - 9, angle),
    outer: polar(ARC_RADIUS + 3, angle),
    label: polar(ARC_RADIUS + 11, angle),
  };
});

/** Fuel gauge + slider — the morning reading is a percentage of the dash gauge. */
export function FuelGaugeInput({
  percent,
  onChange,
  disabled = false,
  label,
  capacityL,
  calibration,
  thresholdPct,
  hint,
  className,
}: FuelGaugeInputProps) {
  const { locale } = useUiT();
  const inputId = useId();
  const value = Math.min(100, Math.max(0, Math.round(percent)));
  const threshold = thresholdPct ?? 20;
  const tone =
    value <= threshold
      ? "var(--a-danger)"
      : value <= threshold + 10
        ? "var(--a-warning)"
        : "var(--a-accent)";
  const needle = polar(32, START_ANGLE + (SWEEP * value) / 100);
  const liters = estimateLiters(value, capacityL, calibration);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="relative mx-auto w-[148px]">
        <svg
          viewBox="0 0 120 108"
          role="img"
          aria-label={`${label} · ${value} %`}
          className="block w-full"
        >
          <path
            d={ARC_PATH}
            fill="none"
            stroke="var(--a-surface-3)"
            strokeWidth={8}
            strokeLinecap="round"
          />
          <path
            d={ARC_PATH}
            fill="none"
            stroke={tone}
            strokeWidth={8}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${value} 100`}
            className="transition-[stroke-dasharray,stroke] duration-200 motion-reduce:transition-none"
          />
          {TICKS.map((tick) => (
            <g key={tick.tick}>
              <line
                x1={tick.inner.x}
                y1={tick.inner.y}
                x2={tick.outer.x}
                y2={tick.outer.y}
                stroke="var(--a-fg-subtle)"
                strokeWidth={1.2}
                opacity={0.7}
              />
              <text
                x={tick.label.x}
                y={tick.label.y + 1}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-a-fg-muted"
                style={{ fontSize: 6 }}
              >
                {tick.tick}
              </text>
            </g>
          ))}
          <line
            x1={60}
            y1={60}
            x2={needle.x}
            y2={needle.y}
            stroke={tone}
            strokeWidth={2.2}
            strokeLinecap="round"
            className="transition-all duration-200 motion-reduce:transition-none"
          />
          <circle
            cx={60}
            cy={60}
            r={3.5}
            fill="var(--a-surface-2)"
            stroke={tone}
            strokeWidth={1.8}
          />
          <text
            x={18}
            y={102}
            textAnchor="middle"
            className="fill-a-fg-muted"
            style={{ fontSize: 9, fontWeight: 600 }}
          >
            E
          </text>
          <text
            x={102}
            y={102}
            textAnchor="middle"
            className="fill-a-fg-muted"
            style={{ fontSize: 9, fontWeight: 600 }}
          >
            F
          </text>
          <text
            x={60}
            y={40}
            textAnchor="middle"
            className="fill-a-fg"
            style={{ fontSize: 20, fontWeight: 700 }}
          >
            {value} %
          </text>
          <text
            x={60}
            y={54}
            textAnchor="middle"
            className="fill-a-fg-muted"
            style={{ fontSize: 9 }}
          >
            {liters === null ? "— L" : `${liters.toLocaleString(locale)} L`}
          </text>
        </svg>
      </div>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <input
        id={inputId}
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        disabled={disabled}
        aria-valuetext={`${value} %`}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-[var(--a-accent)]"
      />
      <div className="flex items-center justify-between gap-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
        <span className="inline-flex items-center gap-1">
          <Fuel className="h-3.5 w-3.5" aria-hidden />
          {value} %
        </span>
        <span className="a-mono a-tabular">
          {liters === null ? "—" : `${liters.toLocaleString(locale)} L`}
        </span>
      </div>
      {hint ? (
        <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">{hint}</p>
      ) : null}
    </div>
  );
}

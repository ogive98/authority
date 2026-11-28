"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type CcTone = "neutral" | "accent" | "success" | "warning" | "danger";

const TONE_TEXT: Record<CcTone, string> = {
  neutral: "text-a-fg",
  accent: "text-a-accent",
  success: "text-a-success",
  warning: "text-a-warning",
  danger: "text-a-danger",
};

const TONE_BG: Record<CcTone, string> = {
  neutral: "bg-a-surface-3 text-a-fg-muted",
  accent: "bg-a-accent-muted text-a-accent",
  success: "bg-a-success-soft text-a-success-fg",
  warning: "bg-a-warning-soft text-a-warning-fg",
  danger: "bg-a-danger-soft text-a-danger-fg",
};

const TONE_LINE: Record<CcTone, string> = {
  neutral: "bg-a-border-subtle",
  accent: "bg-a-accent",
  success: "bg-a-success",
  warning: "bg-a-warning",
  danger: "bg-a-danger",
};

/** Framed metric card — accent hairline, icon medallion, mono value. */
export function CcStat({
  label,
  value,
  hint,
  tone = "neutral",
  icon: Icon,
  footer,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: CcTone;
  icon?: LucideIcon;
  footer?: ReactNode;
}) {
  return (
    <article className="a-card relative overflow-hidden rounded-[var(--a-radius-md)] p-[var(--a-space-4)]">
      <span
        aria-hidden
        className={cn("absolute inset-x-0 top-0 h-0.5", TONE_LINE[tone])}
      />
      <div className="flex items-start justify-between gap-3">
        <p className="text-[length:var(--a-text-xs)] font-medium uppercase tracking-wider text-a-fg-subtle">
          {label}
        </p>
        {Icon ? (
          <span
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-[var(--a-radius-sm)]",
              TONE_BG[tone],
            )}
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} />
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          "a-mono a-tabular mt-2 text-[length:var(--a-text-2xl)] font-medium tracking-tight",
          TONE_TEXT[tone],
        )}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          {hint}
        </p>
      ) : null}
      {footer ? <div className="mt-3">{footer}</div> : null}
    </article>
  );
}

function ratioTone(ratio: number, warn = 0.7, danger = 0.85): CcTone {
  if (ratio >= danger) return "danger";
  if (ratio >= warn) return "warning";
  return "success";
}

/** Radial gauge with thresholds — green / amber / red. */
export function CcGauge({
  label,
  ratio,
  detail,
  caption,
  warn = 0.7,
  danger = 0.85,
}: {
  label: string;
  ratio: number | null;
  detail?: string;
  caption?: string;
  warn?: number;
  danger?: number;
}) {
  const pct =
    ratio == null || !Number.isFinite(ratio)
      ? null
      : Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  const tone = pct == null ? "neutral" : ratioTone(pct / 100, warn, danger);
  const r = 40;
  const c = 2 * Math.PI * r;
  const stroke =
    tone === "danger"
      ? "var(--a-danger)"
      : tone === "warning"
        ? "var(--a-warning)"
        : tone === "success"
          ? "var(--a-accent)"
          : "var(--a-border-strong)";

  return (
    <article className="a-card flex items-center gap-4 rounded-[var(--a-radius-md)] p-[var(--a-space-4)]">
      <div className="relative h-[104px] w-[104px] shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke="var(--a-surface-4)"
            strokeWidth="9"
          />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={stroke}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={pct == null ? c : c - (pct / 100) * c}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className={cn(
              "a-mono a-tabular text-[length:var(--a-text-xl)] font-medium",
              TONE_TEXT[tone],
            )}
          >
            {pct == null ? "—" : `${pct}%`}
          </span>
          <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            {label}
          </span>
        </div>
      </div>
      <div className="min-w-0 flex-1">
        {detail ? (
          <p className="a-mono a-tabular text-[length:var(--a-text-sm)] text-a-fg">
            {detail}
          </p>
        ) : null}
        {caption ? (
          <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
            {caption}
          </p>
        ) : null}
        <p className="mt-2 flex items-center gap-3 text-[length:var(--a-text-xs)] text-a-fg-subtle">
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-a-accent" /> &lt;
            {Math.round(warn * 100)}%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-a-warning" />
            {Math.round(warn * 100)}–{Math.round(danger * 100)}%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-a-danger" /> ≥
            {Math.round(danger * 100)}%
          </span>
        </p>
      </div>
    </article>
  );
}

/** Horizontal usage bar with limit caption (sites / comptes). */
export function CcBar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit?: number | null;
}) {
  const ratio =
    limit && limit > 0 ? Math.min(1, used / limit) : used > 0 ? 0.04 : 0;
  const tone = limit ? ratioTone(ratio, 0.75, 0.95) : "neutral";
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-[length:var(--a-text-sm)]">
        <span className="text-a-fg-muted">{label}</span>
        <span className="a-mono a-tabular text-a-fg">
          {used}
          {limit ? ` / ${limit}` : ""}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-a-surface-4">
        <div
          className={cn("h-full rounded-full", TONE_LINE[tone])}
          style={{ width: `${Math.max(2, ratio * 100)}%` }}
        />
      </div>
    </div>
  );
}

/** Titled section card with optional actions cluster (actions near data). */
export function CcSection({
  title,
  caption,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  caption?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("a-card", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-a-border-subtle px-[var(--a-space-4)] py-3">
        <div className="min-w-0">
          <h2 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
            {title}
          </h2>
          {caption ? (
            <p className="mt-0.5 text-[length:var(--a-text-xs)] text-a-fg-muted">
              {caption}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      <div className={cn("p-[var(--a-space-4)]", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Inline sparkline (no chart lib) with area fill and peak marker. */
export function CcSparkline({
  points,
  label,
  tone = "accent",
  height = 56,
}: {
  points: Array<{ day: string; count: number }>;
  label?: string;
  tone?: CcTone;
  height?: number;
}) {
  const width = 220;
  const max = Math.max(1, ...points.map((p) => p.count));
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const coords = points.map((p, i) => {
    const x = i * step;
    const y = height - 4 - (p.count / max) * (height - 10);
    return { x, y, ...p };
  });
  const line = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const area = `0,${height} ${line} ${width},${height}`;
  const peak = coords.reduce<(typeof coords)[number] | null>(
    (best, c) => (!best || c.count > best.count ? c : best),
    null,
  );
  const stroke =
    tone === "danger"
      ? "var(--a-danger)"
      : tone === "warning"
        ? "var(--a-warning)"
        : tone === "success"
          ? "var(--a-success)"
          : "var(--a-accent)";
  const total = points.reduce((acc, p) => acc + p.count, 0);

  return (
    <div className="rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[length:var(--a-text-xs)] font-medium uppercase tracking-wider text-a-fg-subtle">
          {label ?? "Série"}
        </p>
        <p className={cn("a-mono a-tabular text-[length:var(--a-text-sm)]", TONE_TEXT[tone])}>
          {total}
        </p>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-2 h-14 w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label ?? "Série"} : ${total} sur ${points.length} jours, pic ${peak?.count ?? 0}`}
      >
        <polygon points={area} fill={stroke} opacity="0.12" />
        <polyline
          points={line}
          fill="none"
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {peak && peak.count > 0 ? (
          <circle cx={peak.x} cy={peak.y} r="2.4" fill={stroke} />
        ) : null}
      </svg>
      <div className="mt-1 flex items-center justify-between text-[length:var(--a-text-xs)] text-a-fg-subtle">
        <span>{points[0]?.day ?? "—"}</span>
        <span>
          pic {peak?.count ?? 0} · {peak?.day ?? "—"}
        </span>
        <span>{points[points.length - 1]?.day ?? "—"}</span>
      </div>
    </div>
  );
}

export function BreakerBadge({ state }: { state: "CLOSED" | "OPEN" | "HALF_OPEN" }) {
  const map = {
    CLOSED: { label: "Fermé", className: "bg-a-success-soft text-a-success-fg" },
    HALF_OPEN: { label: "Semi-ouvert", className: "bg-a-warning-soft text-a-warning-fg" },
    OPEN: { label: "Ouvert", className: "bg-a-danger-soft text-a-danger-fg" },
  } as const;
  const item = map[state];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[var(--a-radius-sm)] px-2 py-0.5 text-[length:var(--a-text-xs)] font-medium",
        item.className,
      )}
    >
      {item.label}
    </span>
  );
}

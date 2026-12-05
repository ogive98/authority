"use client";

import Link from "next/link";
import { ABadge, APageSection } from "@/components/a";
import type { CustomerSummary } from "@/lib/customers";

function money(v: string | null | undefined): string {
  if (v == null || v === "") return "—";
  return `${v} TND`;
}

function severityTone(
  s: CustomerSummary["actionRequired"][number]["severity"],
): "danger" | "warning" | "info" | "neutral" {
  if (s === "critical" || s === "high") return "danger";
  if (s === "medium") return "warning";
  return "info";
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="a-underlay space-y-1 px-3 py-2">
      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">{label}</p>
      <p className="a-mono text-[length:var(--a-text-lg)] font-medium">
        {value}
      </p>
    </div>
  );
}

/** Indicateurs, aging AR et actions requises — affichés quel que soit l’onglet. */
export function CustomerRiskPanels({ summary }: { summary: CustomerSummary }) {
  const pressure = summary.finance.creditPressure;
  const aging = summary.finance.aging;

  return (
    <>
      <APageSection title="Indicateurs">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi
            label="Encours"
            value={money(summary.finance.credit.outstandingBalance)}
          />
          <Kpi
            label="Plafond"
            value={money(summary.finance.credit.creditLimit)}
          />
          <Kpi
            label="Dispo. crédit"
            value={money(summary.finance.availableCredit)}
          />
          <Kpi label="Échus" value={String(summary.finance.overdueCount)} />
        </div>
        {pressure?.level === "warn" || pressure?.level === "breach" ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ABadge
              tone={pressure.level === "breach" ? "danger" : "warning"}
            >
              {pressure.level === "breach"
                ? "Crédit dépassé"
                : "Pression crédit"}
            </ABadge>
            <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
              {pressure.ratio != null
                ? `${Math.round(pressure.ratio * 100)}%`
                : "—"}{" "}
              du plafond
              {pressure.warnRatio != null
                ? ` · seuil ${Math.round(pressure.warnRatio * 100)}%`
                : ""}
            </span>
          </div>
        ) : null}
      </APageSection>

      {aging?.buckets?.length ? (
        <APageSection title="Aging AR">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {aging.buckets.map((b) => (
              <div key={b.key} className="a-underlay px-2 py-1.5">
                <p className="text-[10px] text-a-fg-muted">{b.label}</p>
                <p className="a-mono a-tabular text-[length:var(--a-text-sm)]">
                  {b.amountOpen}
                </p>
                <p className="text-[10px] text-a-fg-muted">
                  {b.count} créance{b.count === 1 ? "" : "s"}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
            {aging.asOf ? `Au ${aging.asOf.slice(0, 10)} · ` : ""}
            Échu total {money(aging.overdueTotal)} · TND as-recorded (Finance)
          </p>
        </APageSection>
      ) : null}

      {summary.actionRequired.length > 0 ? (
        <APageSection title="Action requise">
          <ul className="space-y-2">
            {summary.actionRequired.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center gap-2"
              >
                <ABadge tone={severityTone(a.severity)}>{a.severity}</ABadge>
                {a.href ? (
                  <Link
                    href={a.href}
                    className="text-[length:var(--a-text-sm)] text-a-accent hover:underline"
                  >
                    {a.label}
                  </Link>
                ) : (
                  <span className="text-[length:var(--a-text-sm)]">
                    {a.label}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </APageSection>
      ) : null}
    </>
  );
}

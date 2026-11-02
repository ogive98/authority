"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ASkeleton } from "@/components/a";
import { Sparkline } from "@/components/analytics/charts";
import { fetchAnalyticsOverview, type AnalyticsOverview } from "@/lib/analytics";
import { useUiT } from "@/lib/i18n/route-labels";
import { cn } from "@/lib/utils";

type ModuleKey = "sales" | "fleet" | "finance" | "inventory" | "delivery";

type Props = {
  module: ModuleKey;
  className?: string;
};

type Metric = { label: string; value: string };

const TITLES: Record<ModuleKey, string> = {
  sales: "Ventes",
  fleet: "Carburant",
  finance: "Finance",
  inventory: "Stock",
  delivery: "Livraison",
};

function localeTag(locale: string): string {
  return locale === "it" ? "it-IT" : "fr-TN";
}

/** Compact 30-day analytics summary pushed onto each module home page. */
export function ModuleStatsStrip({ module, className }: Props) {
  const { locale, t } = useUiT();
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "hidden">("loading");

  useEffect(() => {
    let cancelled = false;
    fetchAnalyticsOverview()
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setState("hidden");
          return;
        }
        setOverview(res.data);
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("hidden");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "loading") {
    return (
      <section
        className={cn(
          "a-card rounded-[var(--a-radius-md)] px-[var(--a-space-4)] py-[var(--a-space-3)]",
          className,
        )}
        aria-busy="true"
      >
        <ASkeleton className="h-10 w-full" />
      </section>
    );
  }

  if (state === "hidden" || !overview) return null;

  const tag = localeTag(locale);
  const days = overview.windowDays;

  const int = (value: number) => value.toLocaleString(tag);
  const tnd = (value: number) =>
    `${value.toLocaleString(tag, { maximumFractionDigits: 0 })} TND`;
  const liters = (value: number) =>
    `${value.toLocaleString(tag, { maximumFractionDigits: 1 })} L`;

  let metrics: Metric[] = [];
  let series: number[] | null = null;

  if (module === "sales" && overview.sales) {
    const slice = overview.sales;
    metrics = [
      { label: "CA HT", value: tnd(slice.revenueTnd) },
      { label: "Commandes", value: int(slice.confirmed) },
      { label: "Panier moyen", value: tnd(slice.avgBasketTnd) },
    ];
    series = slice.series;
  } else if (module === "fleet" && overview.fleet) {
    const slice = overview.fleet;
    metrics = [
      { label: "Carburant", value: tnd(slice.amountTnd) },
      { label: "Litres", value: liters(slice.liters) },
      {
        label: "Consommation",
        value:
          slice.consumptionL100 === null
            ? "—"
            : `${slice.consumptionL100.toLocaleString(tag, {
                maximumFractionDigits: 1,
              })} L/100`,
      },
    ];
    series = slice.series;
  } else if (module === "finance" && overview.finance) {
    const slice = overview.finance;
    const outstanding = Number.parseFloat(slice.outstandingOpen);
    metrics = [
      {
        label: "Encours",
        value: Number.isFinite(outstanding) ? tnd(outstanding) : "—",
      },
      { label: "En retard", value: int(slice.overdueCount) },
      { label: "Ouverts", value: int(slice.openCount) },
    ];
  } else if (module === "inventory" && overview.inventory) {
    const slice = overview.inventory;
    metrics = [
      { label: "Lignes", value: int(slice.balanceLines) },
      { label: "Disponibles", value: int(slice.positiveAvailableLines) },
      { label: "Lots ouverts", value: int(slice.openLots) },
    ];
  } else if (module === "delivery" && overview.delivery) {
    const slice = overview.delivery;
    metrics = [
      { label: "Prêts", value: int(slice.readyCount) },
      { label: "Assignés", value: int(slice.assignedCount) },
      { label: "En route", value: int(slice.outCount) },
    ];
  } else {
    return null;
  }

  const period =
    days === 30 ? t("30 derniers jours") : `${days} ${t("jours")}`;

  return (
    <section
      className={cn(
        "a-card relative overflow-hidden rounded-[var(--a-radius-md)] px-[var(--a-space-4)] py-[var(--a-space-3)]",
        className,
      )}
      aria-label={`${t("Statistiques")} · ${TITLES[module]}`}
    >
      <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
        <div className="min-w-[8.5rem]">
          <p className="text-[length:var(--a-text-xs)] font-medium uppercase tracking-[0.08em] text-a-fg-subtle">
            {t("Statistiques")} · {period}
          </p>
          <p className="mt-1 text-[length:var(--a-text-sm)] font-medium text-a-fg">
            {t(TITLES[module])}
          </p>
        </div>
        <dl className="flex flex-1 flex-wrap items-center gap-x-7 gap-y-2">
          {metrics.map((metric) => (
            <div key={metric.label} className="a-chart-area">
              <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {t(metric.label)}
              </dt>
              <dd className="a-mono a-tabular text-[length:var(--a-text-lg)] font-medium text-a-fg">
                {metric.value}
              </dd>
            </div>
          ))}
        </dl>
        {series && series.some((value) => value > 0) ? (
          <Sparkline
            values={series}
            ariaLabel={`${t(TITLES[module])} — ${period}`}
            width={120}
            height={34}
            className="hidden sm:block"
          />
        ) : null}
        <Link
          href="/analytics"
          className="text-[length:var(--a-text-sm)] font-medium text-a-accent underline-offset-2 transition-colors hover:underline"
        >
          {t("Voir les statistiques")} <span aria-hidden>→</span>
        </Link>
      </div>
    </section>
  );
}

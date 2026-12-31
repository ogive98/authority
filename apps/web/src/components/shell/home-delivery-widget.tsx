"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DonutChart } from "@/components/analytics/charts";
import { fetchCrateMetrics, type CrateMetrics } from "@/lib/delivery-crates";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { useRouteReachable } from "@/hooks/use-route-reachable";
import { formatIntlDecimal } from "@/lib/i18n/format";

function money(value: number, locale: string): string {
  return `${formatIntlDecimal(value, locale)} TND`;
}

const TRACKING_DOTS = [
  "var(--a-accent)",
  "var(--a-info)",
  "var(--a-fg-subtle)",
  "var(--a-fg-muted)",
] as const;

/**
 * Vue globale caisses & carburant sur Mission Control.
 * Silencieux si le module livraison est absent ou non autorisé.
 */
export function HomeDeliveryWidget() {
  const locale = useIntlLocale();
  const reachable = useRouteReachable();
  // Hidden with the delivery module / prefs: the widget would only offer a
  // link to a blocked /delivery surface.
  const deliveryVisible = reachable("/delivery/crates");
  const [metrics, setMetrics] = useState<CrateMetrics | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!deliveryVisible) return;
    let cancelled = false;
    void (async () => {
      const res = await fetchCrateMetrics(30);
      if (cancelled) return;
      if (!res.ok) {
        setHidden(true);
        return;
      }
      setMetrics(res.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [deliveryVisible]);

  if (!deliveryVisible || hidden || !metrics) return null;

  const measured =
    metrics.conformity.conform +
    metrics.conformity.missing +
    metrics.conformity.excess;
  const conformRate =
    measured > 0 ? Math.round((metrics.conformity.conform / measured) * 100) : 0;

  const cards = [
    {
      label: "Caisses chargées (jour)",
      value: `${metrics.today.smallLoaded} P · ${metrics.today.largeLoaded} G`,
      hint: `période ${metrics.totals.smallLoaded} P · ${metrics.totals.largeLoaded} G`,
    },
    {
      label: "Caisses déposées (jour)",
      value: `${metrics.today.smallDeposited} P · ${metrics.today.largeDeposited} G`,
      hint: `${metrics.today.sheets} feuille(s) du jour`,
    },
    {
      label: "Livreurs couverts",
      value: `${metrics.today.driversCovered}/${metrics.today.driversExpected}`,
      hint:
        metrics.today.driversPending > 0
          ? `${metrics.today.driversPending} à saisir`
          : "tournées complètes",
    },
    {
      label: "Conformité feuilles",
      value: `${conformRate}%`,
      hint: `${metrics.totals.varianceSheets} feuille(s) avec écart`,
    },
    {
      label: "Manque valorisé",
      value: money(metrics.totals.missingValue, locale),
      hint: "retenue livreur (validées)",
    },
    {
      label: "Carburant (période)",
      value: `${metrics.fuel.liters} L`,
      hint: money(metrics.fuel.amount, locale),
    },
    {
      label: "Consommation",
      value: `${formatIntlDecimal(metrics.fuel.l100, locale, 1)} L/100`,
      hint: `${formatIntlDecimal(metrics.fuel.costPerKm, locale)} TND/km`,
    },
    {
      label: "Clients servis",
      value: String(
        metrics.fuel.byClient.filter((row) => row.customerId).length,
      ),
      hint: "prorata commandes livrées",
    },
  ];

  return (
    <section className="a-glass-card a-stagger-in p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[length:var(--a-text-lg)] font-medium tracking-[-0.01em] text-a-fg">
            Caisses & carburant — 30 jours
          </h2>
          <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
            Vue globale quai, livreurs, véhicules et clients servis.
          </p>
        </div>
        <Link
          href="/delivery/crates"
          prefetch={false}
          className="inline-flex h-9 items-center rounded-full bg-a-surface-3 px-3.5 text-[length:var(--a-text-xs)] font-medium text-a-fg transition-colors hover:bg-a-accent hover:text-a-accent-fg"
        >
          Ouvrir caisses & carburant
        </Link>
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card, index) => (
          <div
            key={card.label}
            className="rounded-[18px] bg-a-surface-3 px-3.5 py-3"
          >
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-a-fg-muted">
              <span
                className="inline-block size-1.5 shrink-0 rounded-full"
                style={{ background: TRACKING_DOTS[index % TRACKING_DOTS.length] }}
                aria-hidden
              />
              {card.label}
            </p>
            <p className="a-tabular mt-1.5 text-[length:var(--a-text-lg)] font-semibold tracking-[-0.02em] text-a-fg">
              {card.value}
            </p>
            <p className="mt-0.5 text-[11px] text-a-fg-muted">{card.hint}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
            Caisses par format
          </p>
          <DonutChart
            ariaLabel="Répartition des caisses par format"
            items={[
              { label: "Petit chargé", value: metrics.formatSplit.smallLoaded },
              { label: "Grand chargé", value: metrics.formatSplit.largeLoaded },
              { label: "Petit déposé", value: metrics.formatSplit.smallDeposited },
              { label: "Grand déposé", value: metrics.formatSplit.largeDeposited },
            ]}
            formatValue={(value) => String(value)}
            emptyLabel="Aucune caisse sur la période."
          />
        </div>
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
            Litres par véhicule
          </p>
          <DonutChart
            ariaLabel="Répartition des litres de carburant par véhicule"
            centerLabel={`${metrics.fuel.liters} L`}
            items={metrics.fuel.byVehicle.slice(0, 6).map((row) => ({
              label: row.plate,
              value: row.liters,
            }))}
            formatValue={(value) => `${value} L`}
            emptyLabel="Aucun plein sur la période."
          />
        </div>
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
            Conformité des feuilles
          </p>
          <DonutChart
            ariaLabel="Répartition de la conformité des feuilles"
            centerLabel={`${conformRate}%`}
            items={[
              { label: "Conformes", value: metrics.conformity.conform },
              { label: "Manque", value: metrics.conformity.missing },
              { label: "Excès", value: metrics.conformity.excess },
              { label: "Sans référence J-1", value: metrics.conformity.noReference },
            ]}
            formatValue={(value) => String(value)}
            emptyLabel="Aucune feuille validée sur la période."
          />
        </div>
      </div>

      {metrics.fuel.byClient.length > 0 ? (
        <p className="mt-3 text-[11px] text-a-fg-muted">
          Top client carburant :{" "}
          <span className="text-a-fg">
            {metrics.fuel.byClient[0].customerName}
          </span>{" "}
          — {metrics.fuel.byClient[0].liters} L ·{" "}
          {money(metrics.fuel.byClient[0].amount, locale)} ·{" "}
          {metrics.fuel.byClient[0].orders} commande(s) livrée(s).
        </p>
      ) : null}
    </section>
  );
}

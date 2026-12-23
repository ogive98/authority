"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ABadge,
  AButton,
  AErrorState,
  AForbiddenState,
  AKpiCard,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  ATabs,
} from "@/components/a";
import { DonutChart } from "@/components/analytics/charts";
import {
  fetchCrateMetrics,
  type CrateMetrics,
  type CratePeriodRow,
} from "@/lib/delivery-crates";
import { softPanel } from "@/lib/d294-ui";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; data: CrateMetrics }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type PeriodTab = "days" | "weeks" | "months";

const RANGES = [
  { id: "7", label: "7 jours" },
  { id: "30", label: "30 jours" },
  { id: "90", label: "90 jours" },
];

const PERIOD_TABS = [
  { id: "days", label: "Journalier" },
  { id: "weeks", label: "Hebdomadaire" },
  { id: "months", label: "Mensuel" },
] as const;

function money(value: number, locale: string): string {
  return `${formatIntlDecimal(value, locale)} TND`;
}

function periodLabel(row: CratePeriodRow, tab: PeriodTab): string {
  if (tab === "months") return row.key;
  if (tab === "weeks") return `${row.from.slice(5)} → ${row.to.slice(5)}`;
  return row.from;
}

export function CratesMetricsPanel() {
  const locale = useIntlLocale();
  const [days, setDays] = useState("30");
  const [periodTab, setPeriodTab] = useState<PeriodTab>("days");
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const res = await fetchCrateMetrics(Number(days));
    if (!res.ok) {
      setState(
        res.status === 403
          ? { kind: "forbidden", message: res.message }
          : { kind: "error", message: res.message },
      );
      return;
    }
    setState({ kind: "ok", data: res.data });
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const metrics = state.kind === "ok" ? state.data : null;
  const maxBar = metrics
    ? Math.max(
        1,
        ...metrics.series.map((row) => row.smallLoaded + row.largeLoaded),
      )
    : 1;
  const periodRows = metrics ? [...metrics.periods[periodTab]].reverse() : [];
  const measured =
    metrics
      ? metrics.conformity.conform +
        metrics.conformity.missing +
        metrics.conformity.excess
      : 0;
  const conformRate =
    metrics && measured > 0
      ? Math.round((metrics.conformity.conform / measured) * 100)
      : 0;

  function exportPeriods() {
    if (!metrics) return;
    const header = [
      "periode",
      "du",
      "au",
      "feuilles",
      "petit_chargees",
      "grand_chargees",
      "petit_deposees",
      "grand_deposees",
      "ecarts",
      "manque_petit",
      "manque_grand",
      "manque_valeur_tnd",
      "km",
      "carburant_l",
      "carburant_tnd",
    ];
    const lines = metrics.periods[periodTab].map((row) =>
      [
        row.key,
        row.from,
        row.to,
        row.sheets,
        row.smallLoaded,
        row.largeLoaded,
        row.smallDeposited,
        row.largeDeposited,
        row.varianceSheets,
        row.missingSmall,
        row.missingLarge,
        row.missingValue.toFixed(3),
        row.kmDriven,
        row.fuelLiters,
        row.fuelAmount.toFixed(3),
      ].join(";"),
    );
    const blob = new Blob([[header.join(";"), ...lines].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `caisses-${periodTab}-${metrics.days}j.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportFuel() {
    if (!metrics) return;
    const header = [
      "type",
      "libelle",
      "feuilles",
      "litres",
      "montant_tnd",
      "km",
      "l_100km",
      "cout_km_tnd",
      "prix_litre_tnd",
      "commandes",
    ];
    const rows = [
      ...metrics.fuel.byVehicle.map((row) => [
        "vehicule",
        row.plate,
        row.sheets,
        row.liters,
        row.amount.toFixed(3),
        row.kmDriven,
        row.l100.toFixed(1),
        row.costPerKm.toFixed(3),
        row.pricePerLiter.toFixed(3),
        "",
      ]),
      ...metrics.fuel.byDriver.map((row) => [
        "livreur",
        `${row.employeeMatricule} ${row.employeeName}`,
        row.sheets,
        row.liters,
        row.amount.toFixed(3),
        row.kmDriven,
        row.l100.toFixed(1),
        row.costPerKm.toFixed(3),
        row.pricePerLiter.toFixed(3),
        "",
      ]),
      ...metrics.fuel.byClient.map((row) => [
        "client",
        row.customerName,
        "",
        row.liters,
        row.amount.toFixed(3),
        row.kmDriven,
        "",
        "",
        "",
        row.orders,
      ]),
    ];
    const blob = new Blob(
      [[header.join(";"), ...rows.map((row) => row.join(";"))].join("\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `carburant-${metrics.days}j.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ATabs
          items={RANGES}
          value={days}
          onValueChange={setDays}
          ariaLabel="Période des métriques caisses"
        />
        <div className="flex flex-wrap items-center gap-2">
          {metrics ? (
            <p className="text-[11px] text-a-fg-subtle">
              {metrics.totals.sheets} feuille(s) validée(s) sur {metrics.days} jour(s)
            </p>
          ) : null}
          <AButton type="button" size="sm" variant="ghost" onClick={() => window.print()}>
            Imprimer
          </AButton>
        </div>
      </div>

      {state.kind === "loading" ? <ASkeleton className="h-64 w-full" /> : null}
      {state.kind === "forbidden" ? <AForbiddenState message={state.message} /> : null}
      {state.kind === "error" ? (
        <AErrorState message={state.message} retryable onRetry={() => void load()} />
      ) : null}

      {metrics ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <AKpiCard
              label="Feuilles du jour"
              value={`${metrics.today.validated}/${metrics.today.sheets}`}
              delta={`${metrics.today.driversPending} livreur(s) en attente`}
              deltaTone={metrics.today.driversPending > 0 ? "warning" : "success"}
            />
            <AKpiCard
              label="Caisses chargées aujourd'hui"
              value={`${metrics.today.smallLoaded} P · ${metrics.today.largeLoaded} G`}
              delta={`${metrics.today.smallDeposited} P · ${metrics.today.largeDeposited} G déposées`}
            />
            <AKpiCard
              label="Volume chargé (période)"
              value={`${metrics.totals.smallLoaded} P · ${metrics.totals.largeLoaded} G`}
              delta={`${metrics.totals.sheets} feuille(s)`}
            />
            <AKpiCard
              label="Saisies portail à confirmer"
              value={String(metrics.today.portalDrafts)}
              delta={metrics.today.portalDrafts > 0 ? "action quai requise" : "aucune"}
              deltaTone={metrics.today.portalDrafts > 0 ? "warning" : "success"}
            />
            <AKpiCard
              label="Feuilles avec écart"
              value={String(metrics.totals.varianceSheets)}
              delta={`${conformRate}% conformes`}
              deltaTone={metrics.totals.varianceSheets > 0 ? "warning" : "success"}
            />
            <AKpiCard
              label="Manque valorisé"
              value={money(metrics.totals.missingValue, locale)}
              delta={`${metrics.totals.missingSmall} P · ${metrics.totals.missingLarge} G`}
              deltaTone={metrics.totals.missingValue > 0 ? "warning" : "success"}
            />
            <AKpiCard
              label="Kilométrage (période)"
              value={`${metrics.totals.kmDriven} km`}
              delta="feuilles validées"
            />
            <AKpiCard
              label="Carburant (période)"
              value={`${metrics.totals.fuelLiters} L`}
              delta={money(metrics.totals.fuelAmount, locale)}
            />
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <div className={softPanel}>
              <h2 className="mb-2 text-[length:var(--a-text-md)] font-medium text-a-fg">
                Conformité
              </h2>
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
            <div className={softPanel}>
              <h2 className="mb-2 text-[length:var(--a-text-md)] font-medium text-a-fg">
                Répartition par format
              </h2>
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
            <div className={softPanel}>
              <h2 className="mb-2 text-[length:var(--a-text-md)] font-medium text-a-fg">
                Aujourd&apos;hui
              </h2>
              <DonutChart
                ariaLabel="Répartition des chargements du jour"
                items={[
                  { label: "Petit chargé", value: metrics.today.smallLoaded },
                  { label: "Grand chargé", value: metrics.today.largeLoaded },
                ]}
                formatValue={(value) => String(value)}
                emptyLabel="Aucune feuille aujourd'hui."
              />
              <p className="mt-2 text-[11px] text-a-fg-muted">
                Manque du jour : {money(metrics.today.missingValue, locale)} — carburant{" "}
                {metrics.today.fuelLiters} L.
              </p>
            </div>
          </div>

          <div className={softPanel}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[length:var(--a-text-md)] font-medium text-a-fg">
                  Carburant — consommation, coûts et clients
                </h2>
                <p className="text-[11px] text-a-fg-muted">
                  Feuilles validées · pleins Flotte facturés · km et litres répartis
                  au prorata des commandes livrées.
                </p>
              </div>
              <AButton type="button" size="sm" variant="ghost" onClick={exportFuel}>
                Exporter CSV carburant
              </AButton>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              {[
                {
                  label: "Litres",
                  value: `${metrics.fuel.liters} L`,
                  hint: `${metrics.fuel.sheets} feuille(s) avec plein`,
                },
                {
                  label: "Montant",
                  value: money(metrics.fuel.amount, locale),
                  hint: "factures fournisseur",
                },
                {
                  label: "Consommation",
                  value: `${formatIntlDecimal(metrics.fuel.l100, locale, 1)} L/100`,
                  hint: `${metrics.fuel.kmDriven} km`,
                },
                {
                  label: "Coût / km",
                  value: `${formatIntlDecimal(metrics.fuel.costPerKm, locale)} TND`,
                  hint: "carburant seulement",
                },
                {
                  label: "Prix / litre",
                  value: `${formatIntlDecimal(metrics.fuel.pricePerLiter, locale)} TND`,
                  hint: "moyenne période",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface px-3 py-2"
                >
                  <p className="text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                    {item.label}
                  </p>
                  <p className="a-mono a-tabular text-[length:var(--a-text-lg)] font-medium text-a-fg">
                    {item.value}
                  </p>
                  <p className="text-[11px] text-a-fg-muted">{item.hint}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface p-3">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                  Litres par véhicule
                </p>
                <DonutChart
                  ariaLabel="Répartition des litres par véhicule"
                  centerLabel={`${metrics.fuel.liters} L`}
                  items={metrics.fuel.byVehicle.map((row) => ({
                    label: row.plate,
                    value: row.liters,
                  }))}
                  formatValue={(value) => `${value} L`}
                  emptyLabel="Aucun plein sur la période."
                />
              </div>
              <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface p-3">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                  Litres par livreur
                </p>
                <DonutChart
                  ariaLabel="Répartition des litres par livreur"
                  centerLabel={`${metrics.fuel.byDriver.length}`}
                  items={metrics.fuel.byDriver.map((row) => ({
                    label: row.employeeName,
                    value: row.liters,
                  }))}
                  formatValue={(value) => `${value} L`}
                  emptyLabel="Aucun plein sur la période."
                />
              </div>
            </div>

            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface p-3">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                  Par véhicule
                </p>
                {metrics.fuel.byVehicle.length === 0 ? (
                  <p className="text-[11px] text-a-fg-muted">Aucun plein.</p>
                ) : (
                  <ASoftTable>
                    <ASoftThead>
                      <ASoftTr>
                        <ASoftTh>Véhicule</ASoftTh>
                        <ASoftTh numeric>Litres</ASoftTh>
                        <ASoftTh numeric>Montant</ASoftTh>
                        <ASoftTh numeric>L/100</ASoftTh>
                        <ASoftTh numeric>TND/km</ASoftTh>
                      </ASoftTr>
                    </ASoftThead>
                    <tbody>
                      {metrics.fuel.byVehicle.map((row) => (
                        <ASoftTr key={row.vehicleId ?? "none"}>
                          <ASoftTd>
                            <span className="a-mono">{row.plate}</span>
                          </ASoftTd>
                          <ASoftTd numeric>{row.liters}</ASoftTd>
                          <ASoftTd numeric>{money(row.amount, locale)}</ASoftTd>
                          <ASoftTd numeric>{formatIntlDecimal(row.l100, locale, 1)}</ASoftTd>
                          <ASoftTd numeric>{formatIntlDecimal(row.costPerKm, locale)}</ASoftTd>
                        </ASoftTr>
                      ))}
                    </tbody>
                  </ASoftTable>
                )}
              </div>
              <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface p-3">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                  Par client servi (prorata commandes)
                </p>
                {metrics.fuel.byClient.length === 0 ? (
                  <p className="text-[11px] text-a-fg-muted">
                    Aucune commande livrée rattachée aux tournées.
                  </p>
                ) : (
                  <ASoftTable>
                    <ASoftThead>
                      <ASoftTr>
                        <ASoftTh>Client</ASoftTh>
                        <ASoftTh numeric>Cmd</ASoftTh>
                        <ASoftTh numeric>Km</ASoftTh>
                        <ASoftTh numeric>Litres</ASoftTh>
                        <ASoftTh numeric>Montant</ASoftTh>
                      </ASoftTr>
                    </ASoftThead>
                    <tbody>
                      {metrics.fuel.byClient.map((row) => (
                        <ASoftTr key={row.customerId || "unallocated"}>
                          <ASoftTd>
                            {row.customerName}
                            {row.customerCode ? (
                              <span className="ml-1 a-mono text-[10px] text-a-fg-subtle">
                                {row.customerCode}
                              </span>
                            ) : null}
                          </ASoftTd>
                          <ASoftTd numeric>{row.orders}</ASoftTd>
                          <ASoftTd numeric>{row.kmDriven}</ASoftTd>
                          <ASoftTd numeric>{row.liters}</ASoftTd>
                          <ASoftTd numeric>{money(row.amount, locale)}</ASoftTd>
                        </ASoftTr>
                      ))}
                    </tbody>
                  </ASoftTable>
                )}
              </div>
            </div>
          </div>

          <div className={softPanel}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[length:var(--a-text-md)] font-medium text-a-fg">
                Chargement quotidien
              </h2>
              <div className="flex items-center gap-3 text-[11px] text-a-fg-muted">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-3 rounded-sm bg-a-accent" /> petit
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-3 rounded-sm bg-a-accent/35" /> grand
                </span>
              </div>
            </div>
            <div className="mt-3 flex h-40 items-end gap-[3px]">
              {metrics.series.map((row) => {
                const loaded = row.smallLoaded + row.largeLoaded;
                const smallH = (row.smallLoaded / maxBar) * 100;
                const largeH = (row.largeLoaded / maxBar) * 100;
                return (
                  <div
                    key={row.key}
                    className="group relative flex h-full flex-1 flex-col justify-end"
                    title={`${row.key} · chargées ${row.smallLoaded} P + ${row.largeLoaded} G · déposées ${row.smallDeposited} P + ${row.largeDeposited} G · ${row.sheets} feuille(s)`}
                  >
                    <div
                      className="w-full rounded-t-sm bg-a-accent/35"
                      style={{ height: `${largeH}%` }}
                    />
                    <div
                      className="w-full bg-a-accent"
                      style={{ height: `${smallH}%` }}
                    />
                    {loaded === 0 ? (
                      <div className="absolute inset-x-0 bottom-0 h-px bg-a-border" />
                    ) : null}
                  </div>
                );
              })}
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-a-fg-subtle">
              <span>{metrics.series[0]?.key ?? ""}</span>
              <span>{metrics.series[metrics.series.length - 1]?.key ?? ""}</span>
            </div>
          </div>

          <div className={softPanel}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[length:var(--a-text-md)] font-medium text-a-fg">
                Écarts par période
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <ATabs
                  items={PERIOD_TABS}
                  value={periodTab}
                  onValueChange={(next) => setPeriodTab(next as PeriodTab)}
                  ariaLabel="Granularité des écarts"
                />
                <AButton type="button" size="sm" variant="ghost" onClick={exportPeriods}>
                  Exporter CSV
                </AButton>
              </div>
            </div>
            {periodRows.length === 0 ? (
              <p className="mt-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucune feuille validée sur la période.
              </p>
            ) : (
              <ASoftTable className="mt-2 min-w-[46rem]">
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Période</ASoftTh>
                    <ASoftTh numeric>Feuilles</ASoftTh>
                    <ASoftTh numeric>Chargées</ASoftTh>
                    <ASoftTh numeric>Déposées</ASoftTh>
                    <ASoftTh numeric>Écarts</ASoftTh>
                    <ASoftTh numeric>Manque</ASoftTh>
                    <ASoftTh numeric>Valeur</ASoftTh>
                    <ASoftTh numeric>Km</ASoftTh>
                    <ASoftTh numeric>Carburant</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {periodRows.slice(0, 31).map((row) => (
                    <ASoftTr key={row.key}>
                      <ASoftTd>
                        <span className="a-mono">{periodLabel(row, periodTab)}</span>
                      </ASoftTd>
                      <ASoftTd numeric>{row.sheets}</ASoftTd>
                      <ASoftTd numeric>
                        {row.smallLoaded} P · {row.largeLoaded} G
                      </ASoftTd>
                      <ASoftTd numeric className="text-a-fg-muted">
                        {row.smallDeposited} P · {row.largeDeposited} G
                      </ASoftTd>
                      <ASoftTd numeric>
                        {row.varianceSheets > 0 ? (
                          <ABadge tone="warning">{row.varianceSheets}</ABadge>
                        ) : (
                          <ABadge tone="success">0</ABadge>
                        )}
                      </ASoftTd>
                      <ASoftTd numeric>
                        {row.missingSmall > 0 || row.missingLarge > 0
                          ? `${row.missingSmall} P · ${row.missingLarge} G`
                          : "—"}
                      </ASoftTd>
                      <ASoftTd numeric>
                        {row.missingValue > 0 ? (
                          <span className="text-a-warning">{money(row.missingValue, locale)}</span>
                        ) : (
                          "—"
                        )}
                      </ASoftTd>
                      <ASoftTd numeric>{row.kmDriven}</ASoftTd>
                      <ASoftTd numeric>
                        {row.fuelLiters} L · {money(row.fuelAmount, locale)}
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className={softPanel}>
              <h2 className="mb-2 text-[length:var(--a-text-md)] font-medium text-a-fg">
                Livreurs les plus actifs
              </h2>
              {metrics.topDrivers.length === 0 ? (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Aucune feuille validée sur la période.
                </p>
              ) : (
                <ASoftTable className="min-w-[34rem]">
                  <ASoftThead>
                    <ASoftTr>
                      <ASoftTh>Livreur</ASoftTh>
                      <ASoftTh>Feuilles</ASoftTh>
                      <ASoftTh>Chargées</ASoftTh>
                      <ASoftTh>Manque</ASoftTh>
                      <ASoftTh>Km</ASoftTh>
                      <ASoftTh>Écarts</ASoftTh>
                    </ASoftTr>
                  </ASoftThead>
                  <tbody>
                    {metrics.topDrivers.map((driver) => (
                      <ASoftTr key={driver.employeeId}>
                        <ASoftTd>
                          <a
                            href={`/delivery/crates/${driver.employeeId}`}
                            className="hover:text-a-accent"
                          >
                            <span className="a-mono text-[11px] text-a-fg-muted">
                              {driver.employeeMatricule}
                            </span>{" "}
                            {driver.employeeName}
                          </a>
                        </ASoftTd>
                        <ASoftTd className="a-mono a-tabular">{driver.sheets}</ASoftTd>
                        <ASoftTd className="a-mono a-tabular">
                          {driver.smallLoaded} P · {driver.largeLoaded} G
                        </ASoftTd>
                        <ASoftTd className="a-mono a-tabular">
                          {driver.missingValue > 0 ? (
                            <span className="text-a-warning">{money(driver.missingValue, locale)}</span>
                          ) : (
                            "—"
                          )}
                        </ASoftTd>
                        <ASoftTd className="a-mono a-tabular">{driver.kmDriven}</ASoftTd>
                        <ASoftTd>
                          {driver.varianceSheets > 0 ? (
                            <ABadge tone="warning">{driver.varianceSheets}</ABadge>
                          ) : (
                            <ABadge tone="success">0</ABadge>
                          )}
                        </ASoftTd>
                      </ASoftTr>
                    ))}
                  </tbody>
                </ASoftTable>
              )}
            </div>

            <div className={softPanel}>
              <h2 className="mb-2 text-[length:var(--a-text-md)] font-medium text-a-fg">
                Écarts à surveiller
              </h2>
              {metrics.anomalies.length === 0 ? (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Aucun écart sur les 7 derniers jours — caisses déposées conformes aux références.
                </p>
              ) : (
                <ul className="space-y-2">
                  {metrics.anomalies.map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--a-radius-md)] border border-a-border bg-a-surface px-3 py-2"
                    >
                      <div>
                        <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                          <a
                            href={`/delivery/crates/${row.employeeId}`}
                            className="hover:text-a-accent"
                          >
                            {row.employeeName}
                          </a>
                        </p>
                        <p className="a-mono text-[11px] text-a-fg-muted">{row.date}</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <ABadge tone={row.smallVariance === 0 ? "success" : "warning"}>
                          petit {row.smallVariance > 0 ? "+" : ""}
                          {row.smallVariance}
                        </ABadge>
                        <ABadge tone={row.largeVariance === 0 ? "success" : "warning"}>
                          grand {row.largeVariance > 0 ? "+" : ""}
                          {row.largeVariance}
                        </ABadge>
                        {row.missingValue > 0 ? (
                          <ABadge tone="warning">{money(row.missingValue, locale)}</ABadge>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

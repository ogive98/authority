"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ABadge,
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
import { fetchCrateMetrics, type CrateMetrics } from "@/lib/delivery-crates";
import { softPanel } from "@/lib/d294-ui";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; data: CrateMetrics }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

const RANGES = [
  { id: "7", label: "7 jours" },
  { id: "30", label: "30 jours" },
  { id: "90", label: "90 jours" },
];

export function CratesMetricsPanel() {
  const [days, setDays] = useState("30");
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ATabs
          items={RANGES}
          value={days}
          onValueChange={setDays}
          ariaLabel="Période des métriques caisses"
        />
        {metrics ? (
          <p className="text-[11px] text-a-fg-subtle">
            {metrics.totals.sheets} feuille(s) validée(s) sur {metrics.days} jour(s)
          </p>
        ) : null}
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
              label="Feuilles avec écart"
              value={String(metrics.totals.varianceSheets)}
              delta={
                metrics.totals.varianceSheets > 0
                  ? "écarts constatés"
                  : "aucun écart"
              }
              deltaTone={metrics.totals.varianceSheets > 0 ? "warning" : "success"}
            />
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
                    key={row.date}
                    className="group relative flex h-full flex-1 flex-col justify-end"
                    title={`${row.date} · chargées ${row.smallLoaded} P + ${row.largeLoaded} G · déposées ${row.smallDeposited} P + ${row.largeDeposited} G · ${row.sheets} feuille(s)`}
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
              <span>{metrics.series[0]?.date ?? ""}</span>
              <span>{metrics.series[metrics.series.length - 1]?.date ?? ""}</span>
            </div>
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
                <ASoftTable className="min-w-[30rem]">
                  <ASoftThead>
                    <tr>
                      <ASoftTh>Livreur</ASoftTh>
                      <ASoftTh>Feuilles</ASoftTh>
                      <ASoftTh>Chargées</ASoftTh>
                      <ASoftTh>Déposées</ASoftTh>
                      <ASoftTh>Écarts</ASoftTh>
                    </tr>
                  </ASoftThead>
                  <tbody>
                    {metrics.topDrivers.map((driver) => (
                      <ASoftTr key={driver.employeeId}>
                        <ASoftTd>
                          <span className="a-mono text-[11px] text-a-fg-muted">
                            {driver.employeeMatricule}
                          </span>{" "}
                          {driver.employeeName}
                        </ASoftTd>
                        <ASoftTd className="a-mono a-tabular">
                          {driver.sheets}
                        </ASoftTd>
                        <ASoftTd className="a-mono a-tabular">
                          {driver.smallLoaded} P · {driver.largeLoaded} G
                        </ASoftTd>
                        <ASoftTd className="a-mono a-tabular text-a-fg-muted">
                          {driver.smallDeposited} P · {driver.largeDeposited} G
                        </ASoftTd>
                        <ASoftTd>
                          {driver.varianceSheets > 0 ? (
                            <ABadge tone="warning">
                              {driver.varianceSheets}
                            </ABadge>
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
                          {row.employeeName}
                        </p>
                        <p className="a-mono text-[11px] text-a-fg-muted">{row.date}</p>
                      </div>
                      <div className="flex gap-1.5">
                        <ABadge tone={row.smallVariance === 0 ? "success" : "warning"}>
                          petit {row.smallVariance > 0 ? "+" : ""}
                          {row.smallVariance}
                        </ABadge>
                        <ABadge tone={row.largeVariance === 0 ? "success" : "warning"}>
                          grand {row.largeVariance > 0 ? "+" : ""}
                          {row.largeVariance}
                        </ABadge>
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

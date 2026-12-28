"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Gauge } from "lucide-react";
import {
  ABadge,
  AButton,
  ADecimalField,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AInput,
  AKpiCard,
  APageBody,
  APageSection,
  AScreenHeader,
  ASkeleton,
} from "@/components/a";
import { FuelAlerts } from "@/components/fleet/fuel-alerts";
import { FuelGaugeInput } from "@/components/fleet/fuel-gauge";
import { BarList, TrendChart } from "@/components/analytics/charts";
import {
  fetchFuelOverview,
  saveDailyReadings,
  type FleetFuelOverview,
  type FleetVehicle,
} from "@/lib/fleet";
import { softSelect } from "@/lib/d294-ui";
import { useUiT } from "@/lib/i18n/route-labels";

type Draft = {
  odometerKm: string;
  gaugePercent: number;
  litersInTank: string;
};

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; data: FleetFuelOverview }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

function todayLocalIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseDecimal(value: string): number | null | undefined {
  const text = value.trim();
  if (!text) return undefined;
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(text)) return null;
  const number = Number(text.replace(",", "."));
  return Number.isFinite(number) && number <= 999999999999999 ? number : null;
}

function num(
  value: number | null | undefined,
  locale: string,
  digits = 1,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return value.toLocaleString(locale, { maximumFractionDigits: digits });
}

export default function FleetDailyReadingsPage() {
  const { t, locale } = useUiT();
  const [readOn, setReadOn] = useState(todayLocalIsoDate);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);

  const load = useCallback(async (date: string) => {
    setState({ kind: "loading" });
    const res = await fetchFuelOverview(date);
    if (!res.ok) {
      if (res.status === 403) {
        setState({ kind: "forbidden", message: res.message });
        return;
      }
      setState({ kind: "error", message: res.message });
      return;
    }
    const next: Record<string, Draft> = {};
    for (const item of res.data.items) {
      next[item.vehicle.id] = {
        odometerKm: item.reading?.odometerKm ?? item.vehicle.odometerKm ?? "",
        gaugePercent: item.reading?.gaugePercent ?? 50,
        litersInTank: item.reading?.litersInTank ?? "",
      };
    }
    setDrafts(next);
    setTouched(new Set());
    setState({ kind: "ok", data: res.data });
  }, []);

  useEffect(() => {
    void load(readOn);
  }, [load, readOn]);

  const items = useMemo(
    () => (state.kind === "ok" ? state.data.items : []),
    [state],
  );
  const dirtyItems = items.filter((item) => touched.has(item.vehicle.id));

  const [vehicleQuery, setVehicleQuery] = useState("");
  const [focusIndex, setFocusIndex] = useState(0);

  const filteredItems = useMemo(() => {
    const needle = vehicleQuery.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (item) =>
        item.vehicle.code.toLowerCase().includes(needle) ||
        item.vehicle.plate.toLowerCase().includes(needle),
    );
  }, [items, vehicleQuery]);

  useEffect(() => {
    setFocusIndex(0);
  }, [vehicleQuery, items]);

  const focusedItem = filteredItems[focusIndex] ?? null;

  const consumptionSeries = useMemo(() => {
    const byDate = new Map<string, { liters: number; distance: number }>();
    for (const item of items) {
      for (const point of item.stats.series) {
        const existing = byDate.get(point.date) ?? { liters: 0, distance: 0 };
        const prevPoint = item.stats.series.find(
          (p) => p.date < point.date && p.odometerKm > 0,
        );
        const dayDistance =
          prevPoint && point.odometerKm > prevPoint.odometerKm
            ? point.odometerKm - prevPoint.odometerKm
            : 0;
        byDate.set(point.date, {
          liters: existing.liters,
          distance: existing.distance + dayDistance,
        });
      }
      if (item.stats.window) {
        const windowEnd = item.stats.window.endReadOn;
        const existing = byDate.get(windowEnd) ?? { liters: 0, distance: 0 };
        byDate.set(windowEnd, {
          liters: existing.liters + item.stats.window.litersConsumed,
          distance: existing.distance + item.stats.window.distanceKm,
        });
      }
    }
    return [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, data]) => ({
        label: date.slice(5),
        value:
          data.distance > 0 ? (data.liters / data.distance) * 100 : 0,
        liters: data.liters,
        distance: data.distance,
      }));
  }, [items]);

  const consumptionByVehicle = useMemo(() => {
    return items
      .filter((item) => item.stats.kpis.consumptionL100 !== null)
      .map((item) => ({
        label: `${item.vehicle.code} · ${item.vehicle.plate}`,
        value: item.stats.kpis.consumptionL100 ?? 0,
        hint: `${num(item.stats.kpis.distanceKm, locale, 0)} km · ${num(item.stats.kpis.litersConsumed, locale)} L`,
      }))
      .sort((a, b) => b.value - a.value);
  }, [items, locale]);

  function updateDraft(vehicleId: string, patch: Partial<Draft>) {
    setDrafts((current) => ({
      ...current,
      [vehicleId]: { ...current[vehicleId], ...patch },
    }));
    setTouched((current) => {
      const next = new Set(current);
      next.add(vehicleId);
      return next;
    });
    setSaved(null);
    setError(null);
  }

  async function onSaveAll() {
    if (state.kind !== "ok" || busy) return;
    if (dirtyItems.length === 0) return;
    setError(null);
    const payload: Array<{
      vehicleId: string;
      odometerKm: number;
      gaugePercent: number;
      litersInTank?: number;
    }> = [];
    for (const item of dirtyItems) {
      const draft = drafts[item.vehicle.id];
      if (!draft) continue;
      const odometer = parseDecimal(draft.odometerKm);
      if (odometer === null || odometer === undefined) {
        setError(
          `${item.vehicle.code} · ${t("renseignez un kilométrage valide.")}`,
        );
        return;
      }
      const liters = parseDecimal(draft.litersInTank);
      if (liters === null) {
        setError(
          `${item.vehicle.code} · ${t("litres en réservoir : nombre positif ou nul attendu.")}`,
        );
        return;
      }
      payload.push({
        vehicleId: item.vehicle.id,
        odometerKm: odometer,
        gaugePercent: draft.gaugePercent,
        litersInTank: liters,
      });
    }
    setBusy(true);
    try {
      const res = await saveDailyReadings({ readOn, items: payload });
      if (!res.ok) {
        setError(res.code ? `${res.code} — ${res.message}` : res.message);
        return;
      }
      setSaved(res.data.items.length);
      await load(readOn);
    } finally {
      setBusy(false);
    }
  }

  const kpis = state.kind === "ok" ? state.data.kpis : null;

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Flotte"
        title="Relevés du matin"
        description="Compteur et niveau de jauge par véhicule. La consommation, l’autonomie et les alertes sont recalculées automatiquement."
        primary={
          state.kind === "ok" ? (
            <AButton
              type="button"
              size="sm"
              disabled={busy || dirtyItems.length === 0}
              onClick={() => void onSaveAll()}
            >
              <Gauge className="h-4 w-4" aria-hidden />
              {t("Tout enregistrer")}
            </AButton>
          ) : undefined
        }
      />
      <APageBody>
        <p className="mb-4 text-[length:var(--a-text-sm)]">
          <Link
            href="/fleet"
            className="inline-flex items-center gap-1 text-a-accent underline-offset-2 hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Flotte
          </Link>
          {" · "}
          <Link href="/analytics" className="text-a-fg-muted underline-offset-2 hover:underline">
            Statistiques
          </Link>
        </p>

        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="block w-full max-w-[14rem] space-y-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              {t("Date du relevé")}
            </span>
            <AInput
              type="date"
              max={todayLocalIsoDate()}
              value={readOn}
              onChange={(e) => setReadOn(e.target.value)}
            />
          </label>
          <label className="block w-full max-w-[22rem] space-y-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              {t("Véhicule")}
            </span>
            <select
              className={softSelect}
              value={focusedItem?.vehicle.id ?? ""}
              onChange={(e) => {
                const idx = filteredItems.findIndex(
                  (item) => item.vehicle.id === e.target.value,
                );
                if (idx >= 0) setFocusIndex(idx);
              }}
              aria-label={t("Sélectionner un véhicule")}
            >
              {filteredItems.length === 0 ? (
                <option disabled>{t("Aucun véhicule")}</option>
              ) : (
                filteredItems.map((item, idx) => (
                  <option key={item.vehicle.id} value={item.vehicle.id}>
                    {item.vehicle.code} · {item.vehicle.plate}
                    {idx === focusIndex
                      ? ` · ${idx + 1}/${filteredItems.length}`
                      : ""}
                  </option>
                ))
              )}
            </select>
          </label>
          <label className="block w-full max-w-[14rem] space-y-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              {t("Filtrer")}
            </span>
            <AInput
              value={vehicleQuery}
              onChange={(e) => setVehicleQuery(e.target.value)}
              placeholder={t("Code ou plaque…")}
              aria-label={t("Rechercher un véhicule")}
            />
          </label>
          <div className="flex items-center gap-1 pb-1">
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              aria-label={t("Véhicule précédent")}
              disabled={focusIndex <= 0}
              onClick={() => setFocusIndex((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              aria-label={t("Véhicule suivant")}
              disabled={focusIndex >= filteredItems.length - 1}
              onClick={() =>
                setFocusIndex((i) => Math.min(filteredItems.length - 1, i + 1))
              }
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </AButton>
          </div>
          <p className="inline-flex items-center gap-2 pb-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
            <CalendarDays className="h-4 w-4" aria-hidden />
            {touched.size > 0
              ? `${touched.size} ${t("modifié(s) non enregistré(s)")}`
              : t("Aucune modification en attente.")}
          </p>
        </div>

        {error ? (
          <p role="alert" className="mb-4 text-[length:var(--a-text-sm)] text-a-danger">
            {error}
          </p>
        ) : null}
        {saved !== null ? (
          <p className="mb-4 text-[length:var(--a-text-sm)] text-a-success">
            {saved} {t("relevé(s) enregistré(s).")}
          </p>
        ) : null}

        {state.kind === "loading" && <ASkeleton className="h-60 w-full" />}
        {state.kind === "forbidden" && <AForbiddenState message={state.message} />}
        {state.kind === "error" && <AErrorState message={state.message} />}

        {state.kind === "ok" && kpis ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
              <AKpiCard
                label={t("Véhicules")}
                value={String(kpis.vehicles)}
                delta={
                  kpis.missing > 0
                    ? `${kpis.missing} · ${t("manquant(s)")}`
                    : t("Tous saisis")
                }
                deltaTone={kpis.missing > 0 ? "warning" : "success"}
              />
              <AKpiCard
                label={t("Relevés manquants")}
                value={String(kpis.missing)}
                deltaTone={kpis.missing > 0 ? "warning" : "success"}
              />
              <AKpiCard
                label={t("Consommation moyenne")}
                value={
                  kpis.consumptionL100 === null
                    ? "—"
                    : `${num(kpis.consumptionL100, locale)} L/100`
                }
              />
              <AKpiCard
                label={t("Litres consommés")}
                value={`${num(kpis.litersConsumed, locale)} L`}
              />
              <AKpiCard
                label={t("Carburant acheté")}
                value={`${num(kpis.amountTnd, locale)} TND`}
              />
              <AKpiCard
                label={t("Alertes")}
                value={String(kpis.alerts)}
                delta={`${kpis.overConsumption} · ${t("surconsommation")}`}
                deltaTone={kpis.alerts > 0 ? "warning" : "success"}
              />
            </div>

            {consumptionSeries.length > 0 && (
              <APageSection
                title={t("Consommation dans le temps")}
                description={t("Évolution de la consommation sur 30 jours.")}
              >
                <TrendChart
                  points={consumptionSeries.map((point) => ({
                    label: point.label,
                    value: point.value,
                  }))}
                  formatValue={(value) => `${num(value, locale)} L/100`}
                  ariaLabel={t("Consommation de la flotte")}
                  height={220}
                  reference={
                    kpis.consumptionL100
                      ? {
                          value: kpis.consumptionL100,
                          label: t("Moyenne"),
                          tone: "accent",
                        }
                      : undefined
                  }
                />
              </APageSection>
            )}

            {consumptionByVehicle.length > 0 && (
              <div className="grid gap-4 lg:grid-cols-2">
                <APageSection
                  title={t("Consommation par véhicule")}
                  description={t("L/100 km sur la période.")}
                >
                  <BarList
                    ariaLabel={t("Consommation par véhicule")}
                    items={consumptionByVehicle.slice(0, 8)}
                    formatValue={(value) => `${num(value, locale)} L/100`}
                    emptyLabel={t("Aucune donnée.")}
                  />
                </APageSection>
                <APageSection
                  title={t("Kilométrage par véhicule")}
                  description={t("Distance parcourue sur la période.")}
                >
                  <BarList
                    ariaLabel={t("Kilométrage par véhicule")}
                    items={items
                      .filter((item) => item.stats.kpis.distanceKm > 0)
                      .map((item) => ({
                        label: `${item.vehicle.code} · ${item.vehicle.plate}`,
                        value: item.stats.kpis.distanceKm,
                        hint: `${num(item.stats.kpis.consumptionL100, locale)} L/100`,
                      }))
                      .sort((a, b) => b.value - a.value)
                      .slice(0, 8)}
                    formatValue={(value) => `${num(value, locale, 0)} km`}
                    emptyLabel={t("Aucune donnée.")}
                  />
                </APageSection>
              </div>
            )}

            {filteredItems.length === 0 ? (
              <AEmptyState
                title={
                  vehicleQuery
                    ? t("Aucun véhicule ne correspond à la recherche.")
                    : "Aucun véhicule"
                }
                description={
                  vehicleQuery
                    ? t("Essayez un autre code ou une autre plaque.")
                    : "Créez un véhicule pour commencer les relevés quotidiens."
                }
                actionLabel={vehicleQuery ? undefined : "Ouvrir la flotte"}
                onAction={
                  vehicleQuery
                    ? undefined
                    : () => {
                        window.location.href = "/fleet";
                      }
                }
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {filteredItems.map((item) => (
                  <VehicleReadingCard
                    key={item.vehicle.id}
                    vehicle={item.vehicle}
                    draft={drafts[item.vehicle.id]}
                    dirty={touched.has(item.vehicle.id)}
                    hasReading={item.reading !== null}
                    consumption={item.stats.kpis.consumptionL100}
                    alertCount={item.stats.alerts.length}
                    disabled={busy}
                    focused={focusedItem?.vehicle.id === item.vehicle.id}
                    onChange={(patch) => updateDraft(item.vehicle.id, patch)}
                  />
                ))}
              </div>
            )}

            <APageSection title={t("Anomalies carburant")}>
              {items.every((item) => item.stats.alerts.length === 0) ? (
                <p className="inline-flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
                  <Gauge className="h-4 w-4 text-a-success" aria-hidden />
                  {t("Aucune anomalie détectée.")}
                </p>
              ) : (
                <div className="space-y-4">
                  {items
                    .filter((item) => item.stats.alerts.length > 0)
                    .map((item) => (
                      <div key={item.vehicle.id}>
                        <p className="mb-2 text-[length:var(--a-text-sm)] font-medium">
                          <Link
                            href={`/fleet/${item.vehicle.id}`}
                            className="text-a-accent underline-offset-2 hover:underline"
                          >
                            {item.vehicle.code} · {item.vehicle.plate}
                          </Link>
                        </p>
                        <FuelAlerts alerts={item.stats.alerts} showDate={false} />
                      </div>
                    ))}
                </div>
              )}
            </APageSection>
          </div>
        ) : null}
      </APageBody>
    </div>
  );
}

function VehicleReadingCard({
  vehicle,
  draft,
  dirty,
  hasReading,
  consumption,
  alertCount,
  disabled,
  focused,
  onChange,
}: {
  vehicle: FleetVehicle;
  draft: Draft | undefined;
  dirty: boolean;
  hasReading: boolean;
  consumption: number | null;
  alertCount: number;
  disabled: boolean;
  focused: boolean;
  onChange: (patch: Partial<Draft>) => void;
}) {
  const { t, locale } = useUiT();
  if (!draft) return null;

  return (
    <article
      className={`a-card relative overflow-hidden rounded-[var(--a-radius-md)] p-[var(--a-space-4)]${
        focused ? " ring-2 ring-a-accent/50" : ""
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[length:var(--a-text-sm)] font-medium">
            <Link
              href={`/fleet/${vehicle.id}`}
              className="text-a-accent underline-offset-2 hover:underline"
            >
              {vehicle.code}
            </Link>
          </p>
          <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
            {vehicle.plate}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {dirty ? (
            <ABadge tone="warning">{t("Non enregistré")}</ABadge>
          ) : hasReading ? (
            <ABadge tone="success">{t("Saisi")}</ABadge>
          ) : (
            <ABadge tone="neutral">{t("À saisir")}</ABadge>
          )}
          {alertCount > 0 ? (
            <ABadge tone="danger">{alertCount}</ABadge>
          ) : null}
        </div>
      </div>

      <FuelGaugeInput
        className="my-3"
        percent={draft.gaugePercent}
        onChange={(value) => onChange({ gaugePercent: value })}
        disabled={disabled}
        label={`${t("Niveau de carburant")} · ${vehicle.code}`}
        capacityL={vehicle.tankCapacityL ? Number(vehicle.tankCapacityL) : null}
        calibration={vehicle.gaugeCalibration}
        thresholdPct={vehicle.fuelAlertThresholdPct}
      />

      <div className="space-y-2">
        <ADecimalField
          label={t("Compteur (km)")}
          unit="km"
          value={draft.odometerKm}
          onChange={(e) => onChange({ odometerKm: e.target.value })}
        />
        <ADecimalField
          label={t("Litres présents (optionnel)")}
          unit="L"
          value={draft.litersInTank}
          onChange={(e) => onChange({ litersInTank: e.target.value })}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-a-border-subtle pt-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
        <span>
          {t("Consommation")} :{" "}
          <span className="a-mono a-tabular">
            {consumption === null ? "—" : `${num(consumption, locale)} L/100`}
          </span>
        </span>
        {vehicle.tankCapacityL ? (
          <span className="a-mono a-tabular">{vehicle.tankCapacityL} L</span>
        ) : (
          <span className="text-[color:var(--a-warning)]">
            {t("Réservoir non renseigné")}
          </span>
        )}
      </div>
    </article>
  );
}

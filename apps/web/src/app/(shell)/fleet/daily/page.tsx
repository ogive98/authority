"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Gauge } from "lucide-react";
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
import {
  fetchFuelOverview,
  saveDailyReadings,
  type FleetFuelOverview,
  type FleetVehicle,
} from "@/lib/fleet";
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

  const items = state.kind === "ok" ? state.data.items : [];
  const dirtyItems = items.filter((item) => touched.has(item.vehicle.id));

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
    <>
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
          <Link href="/fleet" className="text-a-accent underline-offset-2 hover:underline">
            ← Flotte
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

            {items.length === 0 ? (
              <AEmptyState
                title="Aucun véhicule"
                description="Créez un véhicule pour commencer les relevés quotidiens."
                actionLabel="Ouvrir la flotte"
                onAction={() => {
                  window.location.href = "/fleet";
                }}
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {items.map((item) => (
                  <VehicleReadingCard
                    key={item.vehicle.id}
                    vehicle={item.vehicle}
                    draft={drafts[item.vehicle.id]}
                    dirty={touched.has(item.vehicle.id)}
                    hasReading={item.reading !== null}
                    consumption={item.stats.kpis.consumptionL100}
                    alertCount={item.stats.alerts.length}
                    disabled={busy}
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
    </>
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
  onChange,
}: {
  vehicle: FleetVehicle;
  draft: Draft | undefined;
  dirty: boolean;
  hasReading: boolean;
  consumption: number | null;
  alertCount: number;
  disabled: boolean;
  onChange: (patch: Partial<Draft>) => void;
}) {
  const { t, locale } = useUiT();
  if (!draft) return null;

  return (
    <article className="a-card relative overflow-hidden rounded-[var(--a-radius-md)] p-[var(--a-space-4)]">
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

"use client";

import { Gauge, NotebookPen, Wrench } from "lucide-react";
import { AKpiCard, AButton, APageSection, ASkeleton } from "@/components/a";
import { TrendChart } from "@/components/analytics/charts";
import { FuelAlerts } from "@/components/fleet/fuel-alerts";
import {
  FLEET_FUEL_TYPE_LABELS,
  type FleetFuelStats,
  type FleetVehicle,
} from "@/lib/fleet";
import { useUiT } from "@/lib/i18n/route-labels";

function num(value: number | null | undefined, locale: string, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return value.toLocaleString(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

export function VehicleFuelPanel({
  vehicle,
  stats,
  loading,
  onOpenReading,
  onOpenTechnical,
}: {
  vehicle: FleetVehicle;
  stats: FleetFuelStats | null;
  loading: boolean;
  onOpenReading: () => void;
  onOpenTechnical: () => void;
}) {
  const { t, locale } = useUiT();

  const points =
    stats?.series
      .filter((point) => point.consumptionL100 !== null)
      .map((point) => ({
        label: point.date.slice(5),
        value: point.consumptionL100 ?? 0,
      })) ?? [];
  const reference = stats?.reference.totalL100 ?? null;
  const variance = stats?.kpis.variancePct ?? null;
  const varianceTone =
    variance === null
      ? "neutral"
      : variance <= 0
        ? "success"
        : variance <= (stats?.reference.thresholdPct ?? 20)
          ? "warning"
          : "danger";
  const latestDate = stats?.latest.readOn ?? null;

  return (
    <APageSection
      title={t("Carburant")}
      action={
        <div className="flex flex-wrap gap-2">
          <AButton type="button" size="sm" variant="secondary" onClick={onOpenTechnical}>
            <Wrench className="h-4 w-4" aria-hidden />
            {t("Fiche technique")}
          </AButton>
          <AButton type="button" size="sm" onClick={onOpenReading}>
            <Gauge className="h-4 w-4" aria-hidden />
            {t("Relevé du jour")}
          </AButton>
        </div>
      }
    >
      {loading && <ASkeleton className="h-40 w-full" />}

      {!loading && stats ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <AKpiCard
              label={t("Consommation")}
              value={stats.kpis.consumptionL100 === null ? "—" : `${num(stats.kpis.consumptionL100, locale)} L/100`}
              delta={
                variance === null
                  ? undefined
                  : `${variance > 0 ? "+" : ""}${num(variance, locale)} %`
              }
              deltaTone={varianceTone}
            />
            <AKpiCard
              label={t("Autonomie estimée")}
              value={
                stats.latest.autonomyKm === null
                  ? "—"
                  : `${num(stats.latest.autonomyKm, locale, 0)} km`
              }
              delta={
                stats.latest.gaugePercent === null
                  ? undefined
                  : `${stats.latest.gaugePercent} %`
              }
            />
            <AKpiCard
              label={t("Coût / 100 km")}
              value={
                stats.kpis.costPer100Km === null
                  ? "—"
                  : `${num(stats.kpis.costPer100Km, locale)} TND`
              }
              delta={
                stats.kpis.pricePerLiter === null
                  ? undefined
                  : `${num(stats.kpis.pricePerLiter, locale, 3)} TND/L`
              }
            />
            <AKpiCard
              label={t("Distance relevée")}
              value={`${num(stats.kpis.distanceKm, locale, 0)} km`}
              delta={`${stats.kpis.fills} ${t("plein(s)")}`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
            <span>
              {t("Dernier relevé")} :{" "}
              <span className="a-mono a-tabular">{latestDate ?? "—"}</span>
            </span>
            <span>
              {t("Référence constructeur")} :{" "}
              <span className="a-mono a-tabular">
                {reference === null ? "—" : `${num(reference, locale)} L/100`}
              </span>
            </span>
            {stats.reference.reeferL100 !== null ? (
              <span>
                {t("dont frigo")} :{" "}
                <span className="a-mono a-tabular">
                  {num(stats.reference.reeferL100, locale)} L/100
                </span>
              </span>
            ) : null}
            {!stats.reliable && stats.available ? (
              <span className="text-[color:var(--a-warning)]">
                {t("Moins de 150 km relevés : consommation indicative.")}
              </span>
            ) : null}
          </div>

          {stats.available && points.length > 0 ? (
            <div>
              <h3 className="mb-1 text-[length:var(--a-text-sm)] font-medium">
                {t("Consommation dans le temps")}
              </h3>
              <TrendChart
                points={points}
                formatValue={(value) => `${num(value, locale)} L/100`}
                ariaLabel={t("Consommation du véhicule")}
                reference={
                  reference === null
                    ? undefined
                    : { value: reference, label: t("Référence"), tone: "warning" }
                }
              />
            </div>
          ) : (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              {stats.available
                ? t("La consommation apparaîtra après quelques relevés.")
                : t("Saisissez au moins deux relevés pour calculer la consommation.")}
            </p>
          )}

          <div>
            <h3 className="mb-2 text-[length:var(--a-text-sm)] font-medium">
              {t("Alertes carburant")}
            </h3>
            <FuelAlerts alerts={stats.alerts} />
          </div>

          <dl className="grid gap-3 border-t border-a-border-subtle pt-3 text-[length:var(--a-text-sm)] sm:grid-cols-2 xl:grid-cols-3">
            <div>
              <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {t("Réservoir")}
              </dt>
              <dd className="a-mono a-tabular">
                {vehicle.tankCapacityL === null
                  ? "—"
                  : `${vehicle.tankCapacityL} L`}
              </dd>
            </div>
            <div>
              <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {t("Conso constructeur")}
              </dt>
              <dd className="a-mono a-tabular">
                {vehicle.consumptionRefL100 === null
                  ? "—"
                  : `${vehicle.consumptionRefL100} L/100`}
              </dd>
            </div>
            <div>
              <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {t("Type carburant")}
              </dt>
              <dd>
                {vehicle.fuelType === null
                  ? "—"
                  : t(FLEET_FUEL_TYPE_LABELS[vehicle.fuelType])}
              </dd>
            </div>
            <div>
              <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {t("Frigo")}
              </dt>
              <dd className="a-mono a-tabular">
                {vehicle.reeferConsumptionLh === null
                  ? "—"
                  : `${vehicle.reeferConsumptionLh} L/h · ${vehicle.reeferHoursPerDay ?? "0"} h/j`}
              </dd>
            </div>
            <div>
              <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {t("Seuil d’alerte")}
              </dt>
              <dd className="a-mono a-tabular">
                +{vehicle.fuelAlertThresholdPct ?? 20} %
              </dd>
            </div>
            <div>
              <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {t("Calibration jauge")}
              </dt>
              <dd className="a-mono a-tabular">
                {vehicle.gaugeCalibration && vehicle.gaugeCalibration.length > 0
                  ? `${vehicle.gaugeCalibration.length} ${t("point(s)")}`
                  : "—"}
              </dd>
            </div>
          </dl>

          {!vehicle.tankCapacityL ? (
            <p className="inline-flex items-center gap-2 text-[length:var(--a-text-sm)] text-[color:var(--a-warning)]">
              <NotebookPen className="h-4 w-4" aria-hidden />
              {t("Renseignez la fiche technique pour convertir la jauge en litres.")}
            </p>
          ) : null}
        </div>
      ) : null}
    </APageSection>
  );
}

"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { ABadge } from "@/components/a";
import type { FleetFuelAlert, FleetFuelAlertCode } from "@/lib/fleet";
import { useUiT } from "@/lib/i18n/route-labels";
import { cn } from "@/lib/utils";

const ALERT_LABELS: Record<FleetFuelAlertCode, string> = {
  OVER_CONSUMPTION: "Surconsommation",
  LOW_AUTONOMY: "Autonomie faible",
  MISSING_READING: "Relevé manquant",
  UNLOGGED_FILL: "Plein probablement non saisi",
  LITERS_OVER_TANK: "Volume supérieur au réservoir",
  GAUGE_MISMATCH: "Jauge incohérente avec le plein",
  ODOMETER_REGRESSION: "Compteur en recul",
  MISSING_TANK_CAPACITY: "Contenance réservoir manquante",
};

function number(value: number, locale: string, digits = 1): string {
  return value.toLocaleString(locale, { maximumFractionDigits: digits });
}

function detail(alert: FleetFuelAlert, locale: string, t: (fr: string) => string) {
  switch (alert.code) {
    case "OVER_CONSUMPTION":
      return `${number(alert.actualL100 ?? 0, locale)} L/100 · ${t("référence")} ${number(alert.referenceL100 ?? 0, locale)} L/100 · ${t("seuil")} +${alert.thresholdPct ?? 0} %`;
    case "LOW_AUTONOMY":
      return `${t("environ")} ${number(alert.autonomyKm ?? 0, locale, 0)} km`;
    case "MISSING_READING":
      return `${alert.days ?? 0} ${t("jour(s) sans relevé")}`;
    case "UNLOGGED_FILL":
      return `${t("hausse de")} ${number(alert.liters ?? 0, locale)} L ${t("sans plein saisi")}`;
    case "LITERS_OVER_TANK":
      return `${number(alert.liters ?? 0, locale)} L ${t("pour un réservoir de")} ${number(alert.tankCapacityL ?? 0, locale)} L`;
    case "GAUGE_MISMATCH":
      return `${number(alert.liters ?? 0, locale)} L ${t("après plein, réservoir")} ${number(alert.tankCapacityL ?? 0, locale)} L`;
    case "ODOMETER_REGRESSION":
      return `${t("compteur")} ${number(alert.odometerKm ?? 0, locale, 0)} km`;
    case "MISSING_TANK_CAPACITY":
      return t("Renseignez la contenance du réservoir pour calculer les litres.");
    default:
      return "";
  }
}

export function FuelAlerts({
  alerts,
  className,
  showDate = true,
}: {
  alerts: FleetFuelAlert[];
  className?: string;
  showDate?: boolean;
}) {
  const { t, locale } = useUiT();

  if (alerts.length === 0) {
    return (
      <p
        className={cn(
          "inline-flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted",
          className,
        )}
      >
        <CheckCircle2 className="h-4 w-4 text-a-success" aria-hidden />
        {t("Aucune anomalie détectée.")}
      </p>
    );
  }

  return (
    <ul className={cn("space-y-2", className)}>
      {alerts.map((alert, index) => (
        <li
          key={`${alert.code}-${alert.date ?? ""}-${index}`}
          className={cn(
            "flex flex-wrap items-start gap-x-3 gap-y-1 rounded-[var(--a-radius-sm)] border px-3 py-2",
            alert.tone === "danger"
              ? "border-[color:var(--a-danger)]/40 bg-[color:var(--a-danger)]/5"
              : "border-[color:var(--a-warning)]/40 bg-[color:var(--a-warning)]/5",
          )}
        >
          <AlertTriangle
            className={cn(
              "mt-0.5 h-4 w-4 shrink-0",
              alert.tone === "danger" ? "text-a-danger" : "text-a-warning",
            )}
            aria-hidden
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                {t(ALERT_LABELS[alert.code])}
              </span>
              <ABadge tone={alert.tone}>{t(alert.tone === "danger" ? "Critique" : "À vérifier")}</ABadge>
              {showDate && alert.date ? (
                <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  {alert.date}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-[length:var(--a-text-xs)] text-a-fg-muted">
              {detail(alert, locale, t)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export { ALERT_LABELS };

"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  CalendarDays,
  CircleDot,
  Coins,
  Droplets,
  Fuel,
  Gauge,
  NotebookPen,
  Tags,
} from "lucide-react";
import {
  ABadge,
  AButton,
  ADecimalField,
  ADrawer,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AInput,
  APageBody,
  APageSection,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftThead,
  ASoftTr,
  ASwitch,
} from "@/components/a";
import { DocumentActions } from "@/components/document-actions";
import { FleetDriverAssignments } from "@/components/fleet-driver-assignments";
import { FuelGaugeInput } from "@/components/fleet/fuel-gauge";
import { VehicleFuelPanel } from "@/components/fleet/vehicle-fuel-panel";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";
import { softFieldLabel, softSelect } from "@/lib/d294-ui";
import { useUiT } from "@/lib/i18n/route-labels";
import {
  FLEET_FUEL_TYPE_LABELS,
  FLEET_LOG_KIND_LABELS,
  FLEET_VEHICLE_STATUS_LABELS,
  createVehicleLog,
  fetchAssignments,
  fetchVehicle,
  fetchVehicleFuelStats,
  fetchVehicleLogs,
  saveDailyReadings,
  updateVehicle,
  type FleetAssignment,
  type FleetFuelFillType,
  type FleetFuelStats,
  type FleetFuelType,
  type FleetLogKind,
  type FleetVehicle,
  type FleetVehicleLog,
  type FleetVehicleStatus,
} from "@/lib/fleet";
import { fetchAssets, type MaintenanceAsset } from "@/lib/maintenance";
import type { PrintDocument } from "@/lib/print-document";

type Load =
  | {
      kind: "ok";
      data: FleetVehicle;
      history: FleetAssignment[];
      logs: FleetVehicleLog[];
    }
  | { kind: "loading" }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type EditForm = {
  plate: string;
  capacityKg: string;
  cold: boolean;
  odometerKm: string;
  usualDriverLabel: string;
  nextServiceKm: string;
  nextServiceAt: string;
  notes: string;
  status: FleetVehicleStatus;
  version: number;
};

type LogForm = {
  kind: FleetLogKind;
  fuelFillType: FleetFuelFillType | "";
  occurredAt: string;
  odometerKm: string;
  liters: string;
  amountTnd: string;
  notes: string;
};

type CalibrationRow = { percent: string; liters: string };

type FuelForm = {
  version: number;
  tankCapacityL: string;
  consumptionRefL100: string;
  fuelType: FleetFuelType | "";
  reeferConsumptionLh: string;
  reeferHoursPerDay: string;
  fuelAlertThresholdPct: string;
  calibration: CalibrationRow[];
};

type ReadingForm = {
  readOn: string;
  odometerKm: string;
  gaugePercent: number;
  litersInTank: string;
};

const FUEL_TYPES = Object.keys(FLEET_FUEL_TYPE_LABELS) as FleetFuelType[];

const STATUSES = Object.keys(
  FLEET_VEHICLE_STATUS_LABELS,
) as FleetVehicleStatus[];

const LOG_KINDS = Object.keys(FLEET_LOG_KIND_LABELS) as FleetLogKind[];

const FLEET_FUEL_FILL_TYPE_LABELS: Record<FleetFuelFillType, string> = {
  FULL: "Plein complet",
  PARTIAL: "Plein partiel",
};

function parseLogDecimal(value: string): number | null | undefined {
  const text = value.trim();
  if (!text) return undefined;
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(text)) return null;
  const number = Number(text.replace(",", "."));
  return Number.isFinite(number) && number <= 999999999999999 ? number : null;
}

function LogKindIcon({ kind }: { kind: FleetLogKind }) {
  const cls = "inline h-3.5 w-3.5 text-a-accent";
  if (kind === "ODOMETER") return <Gauge className={cls} aria-hidden />;
  if (kind === "OIL_CHANGE") return <Droplets className={cls} aria-hidden />;
  if (kind === "TIRES") return <CircleDot className={cls} aria-hidden />;
  if (kind === "FUEL") return <Fuel className={cls} aria-hidden />;
  return <NotebookPen className={cls} aria-hidden />;
}

function statusTone(
  s: FleetVehicleStatus,
): "success" | "warning" | "danger" | "neutral" {
  if (s === "ACTIVE") return "success";
  if (s === "MAINTENANCE") return "warning";
  if (s === "OUT") return "danger";
  return "neutral";
}

function todayLocalIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function FleetVehiclePage() {
  const params = useParams();
  const { t, locale } = useUiT();
  const id = String(params.id ?? "");
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [form, setForm] = useState<EditForm | null>(null);
  const [logForm, setLogForm] = useState<LogForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [mntAsset, setMntAsset] = useState<MaintenanceAsset | null>(null);
  const [fuel, setFuel] = useState<{
    loading: boolean;
    stats: FleetFuelStats | null;
  }>({ loading: true, stats: null });
  const [fuelOpen, setFuelOpen] = useState(false);
  const [fuelForm, setFuelForm] = useState<FuelForm | null>(null);
  const [readingOpen, setReadingOpen] = useState(false);
  const [readingForm, setReadingForm] = useState<ReadingForm | null>(null);
  const [fuelBusy, setFuelBusy] = useState(false);
  const [fuelError, setFuelError] = useState<string | null>(null);
  const searchParams = useSearchParams();
  const [autoLogHandled, setAutoLogHandled] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setState({ kind: "loading" });
    setFuel({ loading: true, stats: null });
    const [vRes, aRes, lRes, mRes, fRes] = await Promise.all([
      fetchVehicle(id),
      fetchAssignments({ vehicleId: id, includeCancelled: true }),
      fetchVehicleLogs(id),
      fetchAssets({ vehicleId: id }),
      fetchVehicleFuelStats(id),
    ]);
    setFuel({
      loading: false,
      stats: fRes.ok ? fRes.data.stats : null,
    });
    if (!vRes.ok) {
      if (vRes.status === 403) {
        setState({ kind: "forbidden", message: vRes.message });
        return;
      }
      setState({ kind: "error", message: vRes.message });
      return;
    }
    setMntAsset(mRes.ok ? (mRes.data.items[0] ?? null) : null);
    setState({
      kind: "ok",
      data: vRes.data,
      history: aRes.ok ? aRes.data.items : [],
      logs: lRes.ok ? lRes.data.items : [],
    });
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (autoLogHandled || state.kind !== "ok") return;
    if (searchParams.get("log") !== "FUEL") return;
    const numeric = (value: string | null) =>
      value && /^\d+(?:[.,]\d+)?$/.test(value) ? value.replace(",", ".") : "";
    setAutoLogHandled(true);
    setLogForm({
      kind: "FUEL",
      fuelFillType:
        searchParams.get("fuelFillType") === "PARTIAL" ? "PARTIAL" : "FULL",
      occurredAt: todayLocalIsoDate(),
      odometerKm: "",
      liters: numeric(searchParams.get("liters")),
      amountTnd: numeric(searchParams.get("amount")),
      notes: "",
    });
    setFormError(null);
    setLogOpen(true);
  }, [autoLogHandled, searchParams, state]);

  function openEdit() {
    if (state.kind !== "ok") return;
    const v = state.data;
    setForm({
      plate: v.plate,
      capacityKg: v.capacityKg ?? "",
      cold: v.cold,
      odometerKm: v.odometerKm ?? "",
      usualDriverLabel: v.usualDriverLabel ?? "",
      nextServiceKm: v.nextServiceKm ?? "",
      nextServiceAt: v.nextServiceAt ?? "",
      notes: v.notes ?? "",
      status: v.status,
      version: v.version,
    });
    setFormError(null);
    setDrawerOpen(true);
  }

  function openLog(kind: FleetLogKind = "FUEL") {
    if (state.kind !== "ok") return;
    setLogForm({
      kind,
      fuelFillType: "",
      occurredAt: todayLocalIsoDate(),
      odometerKm: kind === "FUEL" ? "" : state.data.odometerKm ?? "",
      liters: "",
      amountTnd: "",
      notes: "",
    });
    setFormError(null);
    setLogOpen(true);
  }

  async function onSave() {
    if (!form || state.kind !== "ok") return;
    setBusy(true);
    setFormError(null);
    try {
      const cap = form.capacityKg.trim();
      const odo = form.odometerKm.trim();
      const nextKm = form.nextServiceKm.trim();
      const res = await updateVehicle(state.data.id, {
        version: form.version,
        plate: form.plate.trim(),
        capacityKg: cap ? Number(cap) : null,
        cold: form.cold,
        odometerKm: odo ? Number(odo) : null,
        nextServiceKm: nextKm ? Number(nextKm) : null,
        nextServiceAt: form.nextServiceAt || null,
        notes: form.notes.trim() || null,
        status: form.status,
      });
      if (!res.ok) {
        setFormError(res.message);
        return;
      }
      setDrawerOpen(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function onSaveLog() {
    if (!logForm || state.kind !== "ok" || busy) return;
    setFormError(null);
    const occurredAt = new Date(`${logForm.occurredAt}T12:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(logForm.occurredAt) ||
      Number.isNaN(occurredAt.getTime()) ||
      occurredAt.toISOString().slice(0, 10) !== logForm.occurredAt
    ) {
      setFormError("Renseignez une date valide.");
      return;
    }
    const odo = parseLogDecimal(logForm.odometerKm);
    const liters = parseLogDecimal(logForm.liters);
    const amount = parseLogDecimal(logForm.amountTnd);
    if ([odo, liters, amount].some((value) => value === null)) {
      setFormError(
        "Saisissez des nombres positifs ou nuls, avec au maximum 3 décimales (virgule ou point).",
      );
      return;
    }
    if (logForm.kind === "FUEL") {
      if (odo === undefined) {
        setFormError("Relevez le compteur du véhicule au moment du plein.");
        return;
      }
      if (liters === undefined || liters === 0) {
        setFormError("Renseignez un volume de carburant supérieur à zéro.");
        return;
      }
      if (amount === undefined || amount === 0) {
        setFormError("Renseignez un montant de carburant supérieur à zéro.");
        return;
      }
      if (!logForm.fuelFillType) {
        setFormError("Choisissez si le plein est complet ou partiel.");
        return;
      }
    }
    setBusy(true);
    try {
      const res = await createVehicleLog(state.data.id, {
        kind: logForm.kind,
        fuelFillType: logForm.kind === "FUEL" ? logForm.fuelFillType || undefined : undefined,
        occurredAt: occurredAt.toISOString(),
        odometerKm: odo ?? undefined,
        liters: liters ?? undefined,
        amountTnd: amount ?? undefined,
        notes: logForm.notes.trim() || undefined,
      });
      if (!res.ok) {
        setFormError(res.code ? `${res.code} — ${res.message}` : res.message);
        return;
      }
      setLogOpen(false);
      await load();
    } catch {
      setFormError("Connexion interrompue. Vérifiez le carnet avant de réessayer.");
    } finally {
      setBusy(false);
    }
  }

  function openFuelSheet() {
    if (state.kind !== "ok") return;
    const v = state.data;
    setFuelForm({
      version: v.version,
      tankCapacityL: v.tankCapacityL ?? "",
      consumptionRefL100: v.consumptionRefL100 ?? "",
      fuelType: v.fuelType ?? "",
      reeferConsumptionLh: v.reeferConsumptionLh ?? "",
      reeferHoursPerDay: v.reeferHoursPerDay ?? "",
      fuelAlertThresholdPct: String(v.fuelAlertThresholdPct ?? 20),
      calibration: (v.gaugeCalibration ?? []).map((point) => ({
        percent: String(point.percent),
        liters: String(point.liters),
      })),
    });
    setFuelError(null);
    setFuelOpen(true);
  }

  function openReading() {
    if (state.kind !== "ok") return;
    setReadingForm({
      readOn: todayLocalIsoDate(),
      odometerKm: state.data.odometerKm ?? "",
      gaugePercent: fuel.stats?.latest.gaugePercent ?? 50,
      litersInTank: "",
    });
    setFuelError(null);
    setReadingOpen(true);
  }

  async function onSaveFuelSheet() {
    if (!fuelForm || state.kind !== "ok" || fuelBusy) return;
    setFuelError(null);
    const tank = parseLogDecimal(fuelForm.tankCapacityL);
    const ref = parseLogDecimal(fuelForm.consumptionRefL100);
    const reeferLh = parseLogDecimal(fuelForm.reeferConsumptionLh);
    const reeferHours = parseLogDecimal(fuelForm.reeferHoursPerDay);
    if (
      tank === null ||
      ref === null ||
      reeferLh === null ||
      reeferHours === null
    ) {
      setFuelError(
        "Saisissez des nombres positifs ou nuls, avec au maximum 3 décimales (virgule ou point).",
      );
      return;
    }
    if (tank !== undefined && (tank <= 0 || tank > 2000)) {
      setFuelError("La contenance du réservoir doit être comprise entre 0 et 2 000 L.");
      return;
    }
    if (ref !== undefined && (ref <= 0 || ref > 100)) {
      setFuelError("La consommation constructeur doit être comprise entre 0 et 100 L/100.");
      return;
    }
    if (reeferLh !== undefined && reeferLh > 50) {
      setFuelError("La consommation du frigo ne peut pas dépasser 50 L/h.");
      return;
    }
    if (reeferHours !== undefined && reeferHours > 24) {
      setFuelError("Le frigo ne peut pas fonctionner plus de 24 h par jour.");
      return;
    }
    const thresholdText = fuelForm.fuelAlertThresholdPct.trim();
    const threshold = thresholdText ? Number(thresholdText) : 20;
    if (!Number.isInteger(threshold) || threshold < 1 || threshold > 100) {
      setFuelError("Le seuil d’alerte doit être un entier entre 1 et 100 %.");
      return;
    }
    const calibration: Array<{ percent: number; liters: number }> = [];
    for (const row of fuelForm.calibration) {
      const percentText = row.percent.trim();
      const litersText = row.liters.trim();
      if (!percentText && !litersText) continue;
      const percent = Number(percentText);
      const liters = parseLogDecimal(litersText);
      if (
        !Number.isInteger(percent) ||
        percent < 0 ||
        percent > 100 ||
        liters === null ||
        liters === undefined
      ) {
        setFuelError(
          "Chaque point de calibration exige un pourcentage entier (0–100) et des litres valides.",
        );
        return;
      }
      calibration.push({ percent, liters });
    }
    setFuelBusy(true);
    try {
      const res = await updateVehicle(state.data.id, {
        version: fuelForm.version,
        tankCapacityL: tank ?? null,
        consumptionRefL100: ref ?? null,
        fuelType: fuelForm.fuelType || null,
        reeferConsumptionLh: reeferLh ?? null,
        reeferHoursPerDay: reeferHours ?? null,
        fuelAlertThresholdPct: threshold,
        gaugeCalibration:
          calibration.length > 0
            ? calibration.sort((a, b) => a.percent - b.percent)
            : null,
      });
      if (!res.ok) {
        setFuelError(res.code ? `${res.code} — ${res.message}` : res.message);
        return;
      }
      setFuelOpen(false);
      await load();
    } finally {
      setFuelBusy(false);
    }
  }

  async function onSaveReading() {
    if (!readingForm || state.kind !== "ok" || fuelBusy) return;
    setFuelError(null);
    const readOn = readingForm.readOn;
    const parsedDate = new Date(`${readOn}T12:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(readOn) ||
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== readOn
    ) {
      setFuelError("Renseignez une date valide.");
      return;
    }
    if (readOn > todayLocalIsoDate()) {
      setFuelError("Le relevé ne peut pas être daté dans le futur.");
      return;
    }
    const odometer = parseLogDecimal(readingForm.odometerKm);
    if (odometer === null || odometer === undefined) {
      setFuelError("Renseignez le kilométrage du compteur.");
      return;
    }
    const gauge = readingForm.gaugePercent;
    if (!Number.isInteger(gauge) || gauge < 0 || gauge > 100) {
      setFuelError("La jauge doit être comprise entre 0 et 100 %.");
      return;
    }
    const liters = parseLogDecimal(readingForm.litersInTank);
    if (liters === null) {
      setFuelError("Litres en réservoir : nombre positif ou nul attendu.");
      return;
    }
    setFuelBusy(true);
    try {
      const res = await saveDailyReadings({
        readOn,
        items: [
          {
            vehicleId: state.data.id,
            odometerKm: odometer,
            gaugePercent: gauge,
            litersInTank: liters,
          },
        ],
      });
      if (!res.ok) {
        setFuelError(res.code ? `${res.code} — ${res.message}` : res.message);
        return;
      }
      setReadingOpen(false);
      await load();
    } finally {
      setFuelBusy(false);
    }
  }

  const fuelLiters = logForm ? parseLogDecimal(logForm.liters) : undefined;
  const fuelAmount = logForm ? parseLogDecimal(logForm.amountTnd) : undefined;
  const fuelUnitPrice =
    fuelLiters != null && fuelLiters > 0 && fuelAmount != null && fuelAmount > 0
      ? (fuelAmount / fuelLiters).toLocaleString(locale, {
          minimumFractionDigits: 3,
          maximumFractionDigits: 3,
        })
      : "—";

  const vehicle = state.kind === "ok" ? state.data : null;
  const vehicleLogs = state.kind === "ok" ? state.logs : [];
  const vehicleHistory = state.kind === "ok" ? state.history : [];

  const docRows = !vehicle
    ? []
    : vehicleLogs.length > 0
      ? vehicleLogs.map((l) => ({
          date: l.occurredAt.slice(0, 10),
          type: FLEET_LOG_KIND_LABELS[l.kind],
          plein: l.kind === "FUEL"
            ? t(l.fuelFillType === null ? "Plein non renseigné" : FLEET_FUEL_FILL_TYPE_LABELS[l.fuelFillType])
            : "",
          km: l.odometerKm ?? "",
          litres: l.liters ?? "",
          montantTnd: l.amountTnd ?? "",
          notes: l.notes ?? "",
        }))
      : vehicleHistory.length > 0
        ? vehicleHistory.map((a) => ({
            date: a.assignedAt.slice(0, 10),
            tournee: a.round
              ? `${a.round.date} · ${a.round.status}`
              : a.roundId,
            chauffeur: a.driverLabel,
            chargeKg: a.payloadKg ?? "",
            etat: a.cancelledAt ? "Annulée" : "Ouverte",
          }))
        : [
            {
              code: vehicle.code,
              plaque: vehicle.plate,
              statut: FLEET_VEHICLE_STATUS_LABELS[vehicle.status],
              chauffeur: vehicle.usualDriverLabel ?? "",
              froid: vehicle.cold ? "Oui" : "Non",
              capaciteKg: vehicle.capacityKg ?? "",
              odometreKm: vehicle.odometerKm ?? "",
              prochainEntretienKm: vehicle.nextServiceKm ?? "",
            },
          ];

  async function loadPrintDocument(): Promise<PrintDocument> {
    if (!vehicle) {
      throw new Error(t("Véhicule indisponible pour l’impression."));
    }

    async function fetchAllPages<T>(
      fetchPage: (cursor?: string) => Promise<
        | { ok: true; data: { items: T[]; nextCursor: string | null } }
        | { ok: false; message: string }
      >,
      section: string,
    ): Promise<T[]> {
      const items: T[] = [];
      const seenCursors = new Set<string>();
      let cursor: string | undefined;
      const failureMessage = `${t("Impossible de charger l’historique complet pour l’impression.")} ${section}.`;

      while (true) {
        const res = await fetchPage(cursor).catch(() => {
          throw new Error(`${failureMessage} ${t("Connexion interrompue. Réessayez.")}`);
        });
        if (!res.ok) {
          throw new Error(`${failureMessage} ${res.message}`);
        }
        items.push(...res.data.items);
        const nextCursor = res.data.nextCursor;
        if (nextCursor === null) return items;
        if (
          typeof nextCursor !== "string" ||
          !nextCursor ||
          seenCursors.has(nextCursor)
        ) {
          throw new Error(
            `${failureMessage} ${t("Pagination incohérente : impression annulée pour éviter un document incomplet.")}`,
          );
        }
        seenCursors.add(nextCursor);
        cursor = nextCursor;
      }
    }

    const [logs, assignments] = await Promise.all([
      fetchAllPages<FleetVehicleLog>(
        (cursor) => fetchVehicleLogs(id, { limit: 100, cursor }),
        t("Carnet"),
      ),
      fetchAllPages<FleetAssignment>(
        (cursor) => fetchAssignments({
          vehicleId: id,
          includeCancelled: true,
          limit: 100,
          cursor,
        }),
        t("Affectations"),
      ),
    ]);

    return {
      title: `${t("Véhicule")} ${vehicle.code} — ${vehicle.plate}`,
      lang: locale,
      orientation: "landscape",
      lines: [
        t("Identité"),
        `${t("Code")} : ${vehicle.code}`,
        `${t("Plaque")} : ${vehicle.plate}`,
        `${t("Statut")} : ${t(FLEET_VEHICLE_STATUS_LABELS[vehicle.status])}`,
        `${t("Chauffeur habitué")} : ${vehicle.usualDriverLabel?.trim() || "—"}`,
        `${t("Froid")} : ${t(vehicle.cold ? "Oui" : "Non")}`,
        `${t("Capacité (kg)")} : ${vehicle.capacityKg ?? "—"}`,
        `${t("Odomètre (km)")} : ${vehicle.odometerKm ?? "—"}`,
        `${t("Prochain entretien (km)")} : ${vehicle.nextServiceKm ?? "—"}`,
        `${t("Prochain entretien (date)")} : ${vehicle.nextServiceAt ?? "—"}`,
        `${t("Notes")} : ${vehicle.notes?.trim() || "—"}`,
      ],
      sections: [
        {
          title: t("Carnet"),
          columns: [
            { key: "date", label: t("Date") },
            { key: "type", label: t("Type") },
            { key: "plein", label: t("Type de plein") },
            { key: "km", label: t("Km"), align: "right" },
            { key: "litres", label: t("Litres"), align: "right" },
            { key: "montantTnd", label: t("TND"), align: "right" },
            { key: "notes", label: t("Notes") },
          ],
          rows: logs.map((row) => ({
            date: row.occurredAt.slice(0, 10),
            type: t(FLEET_LOG_KIND_LABELS[row.kind]),
            plein: row.kind === "FUEL"
              ? t(row.fuelFillType === null ? "Plein non renseigné" : FLEET_FUEL_FILL_TYPE_LABELS[row.fuelFillType])
              : "—",
            km: row.odometerKm ?? "—",
            litres: row.liters ?? "—",
            montantTnd: row.amountTnd ?? "—",
            notes: row.notes?.trim() || "—",
          })),
          emptyMessage: t("Carnet vide"),
        },
        {
          title: t("Affectations"),
          columns: [
            { key: "date", label: t("Date") },
            { key: "tournee", label: t("Tournée") },
            { key: "chauffeur", label: t("Chauffeur") },
            { key: "chargeKg", label: t("Charge (kg)"), align: "right" },
            { key: "etat", label: t("État") },
            { key: "notes", label: t("Notes") },
          ],
          rows: assignments.map((a) => ({
            date: a.assignedAt.slice(0, 10),
            tournee: a.round
              ? `${a.round.date} · ${a.round.status}`
              : a.roundId.slice(0, 8),
            chauffeur: a.driverLabel,
            chargeKg: a.payloadKg ?? "—",
            etat: t(a.cancelledAt ? "Annulée" : "Ouverte"),
            notes: a.notes?.trim() || "—",
          })),
          emptyMessage: t("Aucune affectation"),
        },
      ],
    };
  }

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Flotte"
        title={
          state.kind === "ok"
            ? `${state.data.code} · ${state.data.plate}`
            : "Véhicule"
        }
        description={t("Fiche véhicule · identité, livreur affecté, carnet et tournées.")}
        primary={
          state.kind === "ok" ? (
            <AButton type="button" size="sm" onClick={openEdit}>
              {LAYOUT_ACTIONS.edit}
            </AButton>
          ) : undefined
        }
        more={
          vehicle ? (
            <div className="flex flex-wrap items-center gap-2">
              <DocumentActions
                filename={`vehicule-${vehicle.code}`}
                rows={docRows}
                loadPrintDocument={loadPrintDocument}
                message={{
                  title: `Véhicule ${vehicle.code} — ${vehicle.plate}`,
                  lines: [
                    `Statut : ${FLEET_VEHICLE_STATUS_LABELS[vehicle.status]}`,
                    `Chauffeur habitué : ${vehicle.usualDriverLabel?.trim() || "—"}`,
                    `Froid : ${vehicle.cold ? "Oui" : "Non"}`,
                    `Capacité : ${vehicle.capacityKg ?? "—"} kg`,
                    `Odomètre : ${vehicle.odometerKm ?? "—"} km`,
                    `Prochain entretien : ${vehicle.nextServiceKm ?? "—"} km · ${vehicle.nextServiceAt ?? "—"}`,
                    `Carnet : ${vehicleLogs.length} entrée(s) · Affectations : ${vehicleHistory.length}`,
                  ],
                }}
              />
            </div>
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
          <Link
            href="/fleet?tab=planning"
            className="text-a-fg-muted underline-offset-2 hover:underline"
          >
            Planning
          </Link>
          {mntAsset ? (
            <>
              {" · "}
              <Link
                href={`/maintenance/${mntAsset.id}`}
                className="text-a-accent underline-offset-2 hover:underline"
              >
                Équipement maintenance
              </Link>
            </>
          ) : null}
        </p>

        {state.kind === "loading" && <ASkeleton className="h-40 w-full" />}
        {state.kind === "forbidden" && (
          <AForbiddenState message={state.message} />
        )}
        {state.kind === "error" && <AErrorState message={state.message} />}

        {state.kind === "ok" && (
          <>
            {state.data.serviceDue ? (
              <p className="mb-4 text-[length:var(--a-text-sm)] text-[color:var(--a-warning)]">
                Entretien dû
                {state.data.nextServiceAt
                  ? ` · date ${state.data.nextServiceAt}`
                  : ""}
                {state.data.nextServiceKm
                  ? ` · prochain km ${state.data.nextServiceKm}`
                  : ""}
              </p>
            ) : null}

            <APageSection title="Identité">
              <dl className="grid gap-3 sm:grid-cols-2">
                <Item label="Code" value={state.data.code} />
                <Item label="Plaque" value={state.data.plate} mono />
                <Item
                  label="Statut"
                  value={
                    <ABadge tone={statusTone(state.data.status)}>
                      {FLEET_VEHICLE_STATUS_LABELS[state.data.status]}
                    </ABadge>
                  }
                />
                <Item
                  label={t("Ancien chauffeur (texte libre)")}
                  value={state.data.usualDriverLabel?.trim() || "—"}
                />
                <Item
                  label="Froid"
                  value={state.data.cold ? "Oui" : "Non"}
                />
                <Item
                  label="Capacité (kg)"
                  value={state.data.capacityKg ?? "—"}
                  mono
                />
                <Item
                  label="Odomètre (km)"
                  value={state.data.odometerKm ?? "—"}
                  mono
                />
                <Item
                  label="Prochain entretien (km)"
                  value={state.data.nextServiceKm ?? "—"}
                  mono
                />
                <Item
                  label="Prochain entretien (date)"
                  value={state.data.nextServiceAt ?? "—"}
                />
                <Item
                  label="Notes"
                  value={state.data.notes?.trim() || "—"}
                />
              </dl>
            </APageSection>

            <VehicleFuelPanel
              vehicle={state.data}
              stats={fuel.stats}
              loading={fuel.loading}
              onOpenReading={openReading}
              onOpenTechnical={openFuelSheet}
            />

            {state.data.id === id && (
              <FleetDriverAssignments
                key={state.data.id}
                vehicle={state.data}
                disabled={busy || drawerOpen || logOpen || fuelOpen || readingOpen}
                onVehicleUpdated={(updated) => {
                  setState((current) => current.kind === "ok" &&
                    current.data.id === updated.id && updated.version >= current.data.version
                    ? { ...current, data: { ...current.data, version: updated.version,
                        code: updated.code, plate: updated.plate, status: updated.status } }
                    : current);
                }}
              />
            )}

            <APageSection
              title="Carnet"
              action={
                <div className="flex flex-wrap gap-2">
                  <AButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => openLog("FUEL")}
                  >
                    <Fuel className="h-4 w-4" aria-hidden />
                    {t("Saisir un plein")}
                  </AButton>
                  <AButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => openLog("OIL_CHANGE")}
                  >
                    + Entrée carnet
                  </AButton>
                </div>
              }
            >
              {state.logs.length === 0 ? (
                <AEmptyState
                  title="Carnet vide"
                  description="Ajoutez vidange, pneus, carburant ou relevé km."
                  actionLabel="+ Entrée carnet"
                  onAction={() => openLog("OIL_CHANGE")}
                />
              ) : (
                <ASoftTable>
                  <ASoftThead>
                    <tr>
                      <th>
                        <span className={softFieldLabel}>
                          <CalendarDays aria-hidden />
                          Date
                        </span>
                      </th>
                      <th>
                        <span className={softFieldLabel}>
                          <Tags aria-hidden />
                          Type
                        </span>
                      </th>
                      <th>
                        <span className={softFieldLabel}>
                          <Gauge aria-hidden />
                          Km
                        </span>
                      </th>
                      <th>
                        <span className={softFieldLabel}>
                          <Fuel aria-hidden />
                          Litres
                        </span>
                      </th>
                      <th>
                        <span className={softFieldLabel}>
                          <Coins aria-hidden />
                          TND
                        </span>
                      </th>
                      <th>
                        <span className={softFieldLabel}>
                          <NotebookPen aria-hidden />
                          Notes
                        </span>
                      </th>
                    </tr>
                  </ASoftThead>
                  <tbody>
                    {state.logs.map((row) => (
                      <ASoftTr key={row.id}>
                        <td className="a-tabular">
                          {row.occurredAt.slice(0, 10)}
                        </td>
                        <td>
                          <span className="inline-flex items-center gap-1.5">
                            <LogKindIcon kind={row.kind} />
                            {t(FLEET_LOG_KIND_LABELS[row.kind])}
                          </span>
                          {row.kind === "FUEL" && (
                            <div className="mt-1">
                              <ABadge tone="neutral">
                                {t(row.fuelFillType === null ? "Plein non renseigné" : FLEET_FUEL_FILL_TYPE_LABELS[row.fuelFillType])}
                              </ABadge>
                            </div>
                          )}
                        </td>
                        <td className="a-tabular">
                          {row.odometerKm ?? "—"}
                        </td>
                        <td className="a-tabular">{row.liters ?? "—"}</td>
                        <td className="a-tabular">
                          {row.amountTnd ?? "—"}
                        </td>
                        <td>{row.notes?.trim() || "—"}</td>
                      </ASoftTr>
                    ))}
                  </tbody>
                </ASoftTable>
              )}
            </APageSection>

            <APageSection title={t("Affectations aux tournées")}>
              {state.history.length === 0 ? (
                <AEmptyState
                  title="Aucune affectation"
                  description="Affectez ce véhicule depuis le planning flotte."
                />
              ) : (
                <ASoftTable>
                  <ASoftThead>
                    <tr>
                      <th>Date</th>
                      <th>Tournée</th>
                      <th>Chauffeur</th>
                      <th>Charge</th>
                      <th>État</th>
                    </tr>
                  </ASoftThead>
                  <tbody>
                    {state.history.map((a) => (
                      <ASoftTr key={a.id}>
                        <td className="a-tabular">
                          {a.assignedAt.slice(0, 10)}
                        </td>
                        <td>
                          {a.round
                            ? `${a.round.date} · ${a.round.status}`
                            : a.roundId.slice(0, 8)}
                        </td>
                        <td>{a.driverLabel}</td>
                        <td className="a-tabular">
                          {a.payloadKg ?? "—"}
                        </td>
                        <td>
                          <ABadge
                            tone={a.cancelledAt ? "neutral" : "success"}
                          >
                            {a.cancelledAt ? "Annulée" : "Ouverte"}
                          </ABadge>
                        </td>
                      </ASoftTr>
                    ))}
                  </tbody>
                </ASoftTable>
              )}
            </APageSection>
          </>
        )}
      </APageBody>

      <ADrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Modifier véhicule"
      >
        {form && (
          <div className="space-y-3">
            {formError && (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {formError}
              </p>
            )}
            <Field label="Plaque">
              <AInput
                value={form.plate}
                onChange={(e) => setForm({ ...form, plate: e.target.value })}
              />
            </Field>
            <Field label="Capacité (kg)">
              <AInput
                value={form.capacityKg}
                onChange={(e) =>
                  setForm({ ...form, capacityKg: e.target.value })
                }
              />
            </Field>
            <Field label="Odomètre (km)">
              <AInput
                value={form.odometerKm}
                onChange={(e) =>
                  setForm({ ...form, odometerKm: e.target.value })
                }
              />
            </Field>
            <Field label="Prochain entretien (km)">
              <AInput
                value={form.nextServiceKm}
                onChange={(e) =>
                  setForm({ ...form, nextServiceKm: e.target.value })
                }
              />
            </Field>
            <Field label="Prochain entretien (date)">
              <AInput
                type="date"
                value={form.nextServiceAt}
                onChange={(e) =>
                  setForm({ ...form, nextServiceAt: e.target.value })
                }
              />
            </Field>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Froid
              </span>
              <ASwitch
                label="Froid"
                checked={form.cold}
                onCheckedChange={(checked) =>
                  setForm({ ...form, cold: checked })
                }
              />
            </div>
            <Field label="Statut">
              <select
                className={softSelect}
                value={form.status}
                onChange={(e) =>
                  setForm({
                    ...form,
                    status: e.target.value as FleetVehicleStatus,
                  })
                }
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {FLEET_VEHICLE_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Notes">
              <AInput
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <AButton
                type="button"
                variant="secondary"
                onClick={() => setDrawerOpen(false)}
              >
                {LAYOUT_ACTIONS.cancel}
              </AButton>
              <AButton
                type="button"
                disabled={busy}
                onClick={() => void onSave()}
              >
                {LAYOUT_ACTIONS.save}
              </AButton>
            </div>
          </div>
        )}
      </ADrawer>

      <ADrawer
        open={logOpen}
        onOpenChange={(open) => {
          if (!busy) setLogOpen(open);
        }}
        title={t(logForm?.kind === "FUEL" ? "Saisir un plein" : "Entrée carnet")}
      >
        {logForm && (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void onSaveLog();
            }}
          >
            <fieldset disabled={busy} className="min-w-0 space-y-3">
              {formError && (
                <p
                  role="alert"
                  className="text-[length:var(--a-text-sm)] text-a-danger"
                >
                  {t(formError)}
                </p>
              )}
              {logForm.kind === "FUEL" && (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  {t("Relevez le compteur et recopiez les litres et le montant du ticket. Ces trois valeurs sont obligatoires.")}
                </p>
              )}
              <Field label={t("Type")} icon={<Tags />}>
                <select
                  className={softSelect}
                  aria-label={t("Type")}
                  value={logForm.kind}
                  onChange={(e) => {
                    const kind = e.target.value as FleetLogKind;
                    setLogForm({
                      ...logForm,
                      kind,
                      fuelFillType: "",
                      odometerKm: kind === "FUEL" ? "" : logForm.odometerKm,
                    });
                    setFormError(null);
                  }}
                >
                  {LOG_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(FLEET_LOG_KIND_LABELS[k])}
                    </option>
                  ))}
                </select>
              </Field>
              {logForm.kind === "FUEL" && (
                <fieldset className="min-w-0 space-y-2">
                  <legend className={softFieldLabel}>{t("Type de plein")} *</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {(["FULL", "PARTIAL"] as const).map((fillType) => (
                      <label
                        key={fillType}
                        className={`flex items-start gap-2 rounded-[var(--a-radius-md)] border p-3 text-[length:var(--a-text-sm)] ${
                          logForm.fuelFillType === fillType
                            ? "border-a-accent bg-a-surface-3"
                            : "border-a-border-subtle bg-a-surface-2"
                        }`}
                      >
                        <input
                          type="radio"
                          name="fuelFillType"
                          value={fillType}
                          required
                          checked={logForm.fuelFillType === fillType}
                          aria-label={t(FLEET_FUEL_FILL_TYPE_LABELS[fillType])}
                          aria-describedby={`fuel-fill-${fillType}-hint`}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--a-accent)]"
                          onChange={() => {
                            setLogForm({ ...logForm, fuelFillType: fillType });
                            setFormError(null);
                          }}
                        />
                        <span className="min-w-0 space-y-1">
                          <span className="block font-medium">
                            {t(FLEET_FUEL_FILL_TYPE_LABELS[fillType])}
                          </span>
                          <span id={`fuel-fill-${fillType}-hint`} className="block text-a-fg-muted">
                            {t(fillType === "FULL"
                              ? "Réservoir rempli à la fin du ravitaillement."
                              : "Appoint sans remplir le réservoir.")}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <Field label={t("Date")} icon={<CalendarDays />}>
                <AInput
                  type="date"
                  required
                  value={logForm.occurredAt}
                  onChange={(e) =>
                    setLogForm({ ...logForm, occurredAt: e.target.value })
                  }
                />
              </Field>
              <ADecimalField
                label={t(logForm.kind === "FUEL" ? "Compteur au plein (km)" : "Kilométrage")}
                unit="km"
                required={logForm.kind === "FUEL"}
                value={logForm.odometerKm}
                onChange={(e) =>
                  setLogForm({ ...logForm, odometerKm: e.target.value })
                }
              />
              {logForm.kind === "FUEL" && (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  <span>{t("Dernier compteur enregistré")}</span>{" : "}
                  <span className="a-tabular">{vehicle?.odometerKm ?? "—"} km</span>
                </p>
              )}
              <ADecimalField
                label={t("Litres (carburant)")}
                unit="L"
                required={logForm.kind === "FUEL"}
                value={logForm.liters}
                onChange={(e) =>
                  setLogForm({ ...logForm, liters: e.target.value })
                }
              />
              <ADecimalField
                label={t(logForm.kind === "FUEL" ? "Montant du ticket (TND)" : "Montant TND (optionnel)")}
                unit="TND"
                required={logForm.kind === "FUEL"}
                value={logForm.amountTnd}
                onChange={(e) =>
                  setLogForm({ ...logForm, amountTnd: e.target.value })
                }
              />
              {logForm.kind === "FUEL" && (
                <div className="space-y-1 border-y border-a-border-subtle py-3 text-[length:var(--a-text-sm)]">
                  <div
                    className="flex flex-wrap items-center justify-between gap-2"
                    aria-live="polite"
                  >
                    <span>{t("Prix au litre (TND/L)")}</span>
                    <output className="a-mono a-tabular">{fuelUnitPrice}</output>
                  </div>
                  <p className="text-a-fg-muted">
                    {t("Prix d’achat calculé, pas une mesure de consommation.")}
                  </p>
                </div>
              )}
              <Field label={t("Notes")} icon={<NotebookPen />}>
                <AInput
                  maxLength={1000}
                  value={logForm.notes}
                  onChange={(e) =>
                    setLogForm({ ...logForm, notes: e.target.value })
                  }
                />
              </Field>
              <div className="flex justify-end gap-2 pt-2">
                <AButton
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setLogOpen(false)}
                >
                  {LAYOUT_ACTIONS.cancel}
                </AButton>
                <AButton type="submit" disabled={busy}>
                  {busy ? "Enregistrement…" : LAYOUT_ACTIONS.save}
                </AButton>
              </div>
            </fieldset>
          </form>
        )}
      </ADrawer>

      <ADrawer
        open={fuelOpen}
        onOpenChange={(open) => {
          if (!fuelBusy) setFuelOpen(open);
        }}
        title={t("Fiche technique carburant")}
      >
        {fuelForm && (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void onSaveFuelSheet();
            }}
          >
            <fieldset disabled={fuelBusy} className="min-w-0 space-y-3">
              {fuelError && (
                <p role="alert" className="text-[length:var(--a-text-sm)] text-a-danger">
                  {t(fuelError)}
                </p>
              )}
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                {t("Ces valeurs viennent du constructeur. Elles servent de référence pour détecter une surconsommation.")}
              </p>
              <ADecimalField
                label={t("Contenance réservoir (L)")}
                unit="L"
                value={fuelForm.tankCapacityL}
                onChange={(e) =>
                  setFuelForm({ ...fuelForm, tankCapacityL: e.target.value })
                }
              />
              <ADecimalField
                label={t("Consommation constructeur (L/100)")}
                unit="L/100"
                value={fuelForm.consumptionRefL100}
                onChange={(e) =>
                  setFuelForm({ ...fuelForm, consumptionRefL100: e.target.value })
                }
              />
              <Field label={t("Type carburant")}>
                <select
                  className={softSelect}
                  aria-label={t("Type carburant")}
                  value={fuelForm.fuelType}
                  onChange={(e) =>
                    setFuelForm({
                      ...fuelForm,
                      fuelType: e.target.value as FleetFuelType | "",
                    })
                  }
                >
                  <option value="">{t("Non renseigné")}</option>
                  {FUEL_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(FLEET_FUEL_TYPE_LABELS[type])}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <ADecimalField
                  label={t("Frigo (L/h)")}
                  unit="L/h"
                  value={fuelForm.reeferConsumptionLh}
                  onChange={(e) =>
                    setFuelForm({ ...fuelForm, reeferConsumptionLh: e.target.value })
                  }
                />
                <ADecimalField
                  label={t("Frigo (h/jour)")}
                  unit="h"
                  value={fuelForm.reeferHoursPerDay}
                  onChange={(e) =>
                    setFuelForm({ ...fuelForm, reeferHoursPerDay: e.target.value })
                  }
                />
              </div>
              <Field label={t("Seuil d’alerte de surconsommation (%)")}>
                <AInput
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={fuelForm.fuelAlertThresholdPct}
                  onChange={(e) =>
                    setFuelForm({
                      ...fuelForm,
                      fuelAlertThresholdPct: e.target.value,
                    })
                  }
                />
              </Field>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={softFieldLabel}>{t("Calibration jauge")}</span>
                  <AButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setFuelForm({
                        ...fuelForm,
                        calibration: [
                          ...fuelForm.calibration,
                          { percent: "", liters: "" },
                        ],
                      })
                    }
                  >
                    + {t("Point")}
                  </AButton>
                </div>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {t("Facultatif. Exemple : 50 % = 32 L si la jauge n’est pas linéaire.")}
                </p>
                {fuelForm.calibration.length === 0 ? (
                  <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    {t("Aucune calibration : conversion linéaire 0–100 %.")}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {fuelForm.calibration.map((row, index) => (
                      <li key={index} className="flex items-end gap-2">
                        <label className="flex-1 space-y-1">
                          <span className="block text-[length:var(--a-text-xs)] text-a-fg-muted">
                            {t("Jauge (%)")}
                          </span>
                          <AInput
                            type="number"
                            min={0}
                            max={100}
                            step={1}
                            value={row.percent}
                            onChange={(e) => {
                              const next = [...fuelForm.calibration];
                              next[index] = { ...row, percent: e.target.value };
                              setFuelForm({ ...fuelForm, calibration: next });
                            }}
                          />
                        </label>
                        <label className="flex-1 space-y-1">
                          <span className="block text-[length:var(--a-text-xs)] text-a-fg-muted">
                            {t("Litres")}
                          </span>
                          <AInput
                            inputMode="decimal"
                            value={row.liters}
                            onChange={(e) => {
                              const next = [...fuelForm.calibration];
                              next[index] = { ...row, liters: e.target.value };
                              setFuelForm({ ...fuelForm, calibration: next });
                            }}
                          />
                        </label>
                        <AButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setFuelForm({
                              ...fuelForm,
                              calibration: fuelForm.calibration.filter(
                                (_, rowIndex) => rowIndex !== index,
                              ),
                            })
                          }
                        >
                          {LAYOUT_ACTIONS.cancel}
                        </AButton>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <AButton
                  type="button"
                  variant="secondary"
                  disabled={fuelBusy}
                  onClick={() => setFuelOpen(false)}
                >
                  {LAYOUT_ACTIONS.cancel}
                </AButton>
                <AButton type="submit" disabled={fuelBusy}>
                  {fuelBusy ? "Enregistrement…" : LAYOUT_ACTIONS.save}
                </AButton>
              </div>
            </fieldset>
          </form>
        )}
      </ADrawer>

      <ADrawer
        open={readingOpen}
        onOpenChange={(open) => {
          if (!fuelBusy) setReadingOpen(open);
        }}
        title={t("Relevé du jour")}
      >
        {readingForm && (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void onSaveReading();
            }}
          >
            <fieldset disabled={fuelBusy} className="min-w-0 space-y-3">
              {fuelError && (
                <p role="alert" className="text-[length:var(--a-text-sm)] text-a-danger">
                  {t(fuelError)}
                </p>
              )}
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                {t("Relevez le compteur et la jauge le matin. La consommation est calculée automatiquement.")}
              </p>
              <Field label={t("Date")} icon={<CalendarDays />}>
                <AInput
                  type="date"
                  required
                  max={todayLocalIsoDate()}
                  value={readingForm.readOn}
                  onChange={(e) =>
                    setReadingForm({ ...readingForm, readOn: e.target.value })
                  }
                />
              </Field>
              <FuelGaugeInput
                percent={readingForm.gaugePercent}
                onChange={(value) =>
                  setReadingForm({ ...readingForm, gaugePercent: value })
                }
                label={t("Niveau de carburant")}
                capacityL={
                  state.kind === "ok" && state.data.tankCapacityL
                    ? Number(state.data.tankCapacityL)
                    : null
                }
                calibration={
                  state.kind === "ok" ? state.data.gaugeCalibration : null
                }
                thresholdPct={
                  state.kind === "ok" ? state.data.fuelAlertThresholdPct : 20
                }
                hint={t("Faites glisser la jauge jusqu’au niveau affiché au tableau de bord.")}
              />
              <ADecimalField
                label={t("Compteur (km)")}
                unit="km"
                required
                value={readingForm.odometerKm}
                onChange={(e) =>
                  setReadingForm({ ...readingForm, odometerKm: e.target.value })
                }
              />
              <ADecimalField
                label={t("Litres réellement présents (optionnel)")}
                unit="L"
                value={readingForm.litersInTank}
                onChange={(e) =>
                  setReadingForm({ ...readingForm, litersInTank: e.target.value })
                }
              />
              <div className="flex justify-end gap-2 pt-2">
                <AButton
                  type="button"
                  variant="secondary"
                  disabled={fuelBusy}
                  onClick={() => setReadingOpen(false)}
                >
                  {LAYOUT_ACTIONS.cancel}
                </AButton>
                <AButton type="submit" disabled={fuelBusy}>
                  {fuelBusy ? "Enregistrement…" : LAYOUT_ACTIONS.save}
                </AButton>
              </div>
            </fieldset>
          </form>
        )}
      </ADrawer>
    </div>
  );
}

function Item({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div>
      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
        {label}
      </dt>
      <dd
        className={
          mono
            ? "a-mono mt-0.5 text-[length:var(--a-text-sm)]"
            : "mt-0.5 text-[length:var(--a-text-sm)]"
        }
      >
        {value}
      </dd>
    </div>
  );
}

function Field({
  label,
  children,
  icon,
}: {
  label: string;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className={softFieldLabel}>
        {icon}
        {label}
      </span>
      {children}
    </label>
  );
}

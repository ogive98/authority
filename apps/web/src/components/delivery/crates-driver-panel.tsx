"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AField,
  AForbiddenState,
  AInput,
  AKpiCard,
  APageBody,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import { DonutChart } from "@/components/analytics/charts";
import {
  CRATE_SHEET_STATUS_LABELS,
  fetchCrateDriver,
  upsertCrateSheet,
  validateCrateSheet,
  type CrateDriverDetail,
  type CrateSheet,
} from "@/lib/delivery-crates";
import { softFieldLabel, softPanel, softSelect } from "@/lib/d294-ui";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; data: CrateDriverDetail }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type Form = {
  smallDeposited: number;
  smallLoaded: number;
  largeDeposited: number;
  largeLoaded: number;
  vehicleId: string;
  kmDriven: string;
  fuelLiters: string;
  fuelAmount: string;
  notes: string;
};

const EMPTY_FORM: Form = {
  smallDeposited: 0,
  smallLoaded: 0,
  largeDeposited: 0,
  largeLoaded: 0,
  vehicleId: "",
  kmDriven: "",
  fuelLiters: "",
  fuelAmount: "",
  notes: "",
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function money(value: number, locale: string): string {
  return `${formatIntlDecimal(value, locale)} TND`;
}

function varianceTotal(sheet: CrateSheet): number {
  return (
    sheet.variance.smallDeposited +
    sheet.variance.largeDeposited +
    sheet.variance.smallLoaded +
    sheet.variance.largeLoaded
  );
}

function formFromSheet(
  sheet: CrateSheet | null,
  defaultVehicleId = "",
): Form {
  if (!sheet) return { ...EMPTY_FORM, vehicleId: defaultVehicleId };
  return {
    smallDeposited: sheet.smallDeposited,
    smallLoaded: sheet.smallLoaded,
    largeDeposited: sheet.largeDeposited,
    largeLoaded: sheet.largeLoaded,
    vehicleId: sheet.vehicleId ?? defaultVehicleId,
    kmDriven: sheet.kmDriven !== null ? String(sheet.kmDriven) : "",
    fuelLiters: sheet.fuelLiters !== null ? String(sheet.fuelLiters) : "",
    fuelAmount: sheet.fuelAmount !== null ? String(sheet.fuelAmount) : "",
    notes: sheet.notes ?? "",
  };
}

function Stepper({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
        {label}
      </span>
      <input
        type="number"
        min={0}
        max={9999}
        inputMode="numeric"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const next = Number(e.target.value);
          onChange(Number.isFinite(next) ? Math.max(0, Math.min(9999, Math.trunc(next))) : 0);
        }}
        className="a-input a-mono a-tabular h-10 w-full text-center"
      />
    </label>
  );
}

function DecimalInput({
  label,
  value,
  onChange,
  disabled,
  step,
  suffix,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  step?: string;
  suffix?: string;
}) {
  return (
    <label className="block space-y-1">
      <span className={softFieldLabel}>{label}</span>
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          min={0}
          step={step ?? "1"}
          inputMode="decimal"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="a-input a-mono a-tabular h-10 w-full text-right"
        />
        {suffix ? <span className="text-[11px] text-a-fg-muted">{suffix}</span> : null}
      </div>
    </label>
  );
}

export function CratesDriverPanel({ employeeId }: { employeeId: string }) {
  const locale = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [days, setDays] = useState(30);
  const [form, setForm] = useState<Form>({ ...EMPTY_FORM });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (windowDays: number) => {
      setState({ kind: "loading" });
      const res = await fetchCrateDriver(employeeId, windowDays);
      if (!res.ok) {
        setState(
          res.status === 403 || res.status === 404
            ? { kind: "forbidden", message: res.message }
            : { kind: "error", message: res.message },
        );
        return;
      }
      setState({ kind: "ok", data: res.data });
      setForm(formFromSheet(res.data.today, res.data.defaultVehicleId ?? ""));
    },
    [employeeId],
  );

  useEffect(() => {
    void load(days);
  }, [load, days]);

  const data = state.kind === "ok" ? state.data : null;
  const today = data?.today ?? null;
  const locked = today?.status === "VALIDATED";

  const conformity = useMemo(() => {
    if (!data) {
      return { conform: 0, missing: 0, excess: 0, noReference: 0, rate: 0 };
    }
    let conform = 0;
    let missing = 0;
    let excess = 0;
    let noReference = 0;
    for (const sheet of data.history) {
      if (!sheet.referenceDate) {
        noReference += 1;
        continue;
      }
      if (sheet.missing.small + sheet.missing.large > 0) {
        missing += 1;
      } else if (varianceTotal(sheet) !== 0) {
        excess += 1;
      } else {
        conform += 1;
      }
    }
    const measured = conform + missing + excess;
    return {
      conform,
      missing,
      excess,
      noReference,
      rate: measured > 0 ? Math.round((conform / measured) * 100) : 0,
    };
  }, [data]);

  function setCount(key: "smallDeposited" | "smallLoaded" | "largeDeposited" | "largeLoaded", value: number) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function fuelWithoutVehicle(): boolean {
    const hasFuel =
      Boolean(form.fuelLiters.trim()) || Boolean(form.fuelAmount.trim());
    return hasFuel && !form.vehicleId;
  }

  function payload() {
    const km = form.kmDriven.trim() ? Number(form.kmDriven) : undefined;
    const liters = form.fuelLiters.trim() ? Number(form.fuelLiters) : undefined;
    const amount = form.fuelAmount.trim() ? Number(form.fuelAmount) : undefined;
    return {
      date: todayIso(),
      employeeId,
      smallDeposited: form.smallDeposited,
      smallLoaded: form.smallLoaded,
      largeDeposited: form.largeDeposited,
      largeLoaded: form.largeLoaded,
      vehicleId: form.vehicleId || null,
      ...(km !== undefined && Number.isFinite(km) ? { kmDriven: Math.max(0, Math.trunc(km)) } : {}),
      ...(liters !== undefined && Number.isFinite(liters) ? { fuelLiters: Math.max(0, liters) } : {}),
      ...(amount !== undefined && Number.isFinite(amount) ? { fuelAmount: Math.max(0, amount) } : {}),
      notes: form.notes.trim() || undefined,
    };
  }

  async function save(): Promise<CrateSheet | null> {
    if (fuelWithoutVehicle()) {
      setActionError(
        "Carburant saisi : sélectionnez le véhicule pour créer le plein Flotte.",
      );
      return null;
    }
    setBusy(true);
    setActionError(null);
    setNotice(null);
    const res = await upsertCrateSheet(payload());
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return null;
    }
    setNotice("Feuille enregistrée.");
    await load(days);
    return res.data;
  }

  async function saveAndValidate() {
    if (fuelWithoutVehicle()) {
      setActionError(
        "Carburant saisi : sélectionnez le véhicule pour créer le plein Flotte.",
      );
      return;
    }
    setBusy(true);
    setActionError(null);
    setNotice(null);
    const saved = await upsertCrateSheet(payload());
    if (!saved.ok) {
      setBusy(false);
      setActionError(saved.message);
      return;
    }
    const validated = await validateCrateSheet(saved.data.id);
    setBusy(false);
    if (!validated.ok) {
      setActionError(validated.message);
      return;
    }
    setNotice("Feuille validée — écarts figés.");
    await load(days);
  }

  async function validateDraft(sheet: CrateSheet) {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    const res = await validateCrateSheet(sheet.id);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setNotice(`Feuille du ${sheet.date} validée.`);
    await load(days);
  }

  function exportCsv() {
    if (!data) return;
    const header = [
      "date",
      "statut",
      "source",
      "petit_deposees",
      "petit_chargees",
      "grand_deposees",
      "grand_chargees",
      "manque_petit",
      "manque_grand",
      "manque_valeur",
      "km",
      "carburant_l",
      "carburant_tnd",
      "vehicule",
    ];
    const lines = data.history.map((sheet) =>
      [
        sheet.date,
        sheet.status,
        sheet.source,
        sheet.smallDeposited,
        sheet.smallLoaded,
        sheet.largeDeposited,
        sheet.largeLoaded,
        sheet.missing.small,
        sheet.missing.large,
        sheet.missing.value.toFixed(3),
        sheet.kmDriven ?? "",
        sheet.fuelLiters ?? "",
        sheet.fuelAmount ?? "",
        sheet.vehiclePlate ?? "",
      ].join(";"),
    );
    const blob = new Blob([[header.join(";"), ...lines].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `caisses-${data.driver.matricule}-${todayIso()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!data) {
    return (
      <>
        <AScreenHeader kicker="Logistique" title="Fiche livreur" />
        <APageBody>
          {state.kind === "loading" ? (
            <div className="space-y-3">
              <ASkeleton className="h-24 w-full" />
              <ASkeleton className="h-64 w-full" />
            </div>
          ) : null}
          {state.kind === "forbidden" ? <AForbiddenState message={state.message} /> : null}
          {state.kind === "error" ? (
            <AErrorState message={state.message} retryable onRetry={() => void load(days)} />
          ) : null}
        </APageBody>
      </>
    );
  }

  return (
    <>
      <AScreenHeader
        kicker="Logistique · Caisses & carburant"
        title={data.driver.displayName}
        description={`${data.driver.matricule} · cumul sur ${data.days} jours · prix caisse ${money(data.prices.small, locale)} (P) / ${money(data.prices.large, locale)} (G)`}
        breadcrumb={
          <Link href="/delivery/crates" className="hover:text-a-fg">
            ← Retour au quai
          </Link>
        }
        actions={
          <AButton type="button" size="sm" variant="ghost" onClick={() => window.print()}>
            Imprimer
          </AButton>
        }
      />
      <APageBody>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {[7, 30, 90].map((window) => (
                <AButton
                  key={window}
                  type="button"
                  size="sm"
                  variant={days === window ? "primary" : "ghost"}
                  onClick={() => setDays(window)}
                >
                  {window} j
                </AButton>
              ))}
            </div>
            <AButton type="button" size="sm" variant="ghost" onClick={() => void load(days)}>
              Actualiser
            </AButton>
          </div>

          {actionError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {actionError}
            </p>
          ) : null}
          {notice ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-success-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-success-fg">
              {notice}
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <AKpiCard
              label="Caisses chargées"
              value={`${data.kpis.smallLoaded} P · ${data.kpis.largeLoaded} G`}
              delta={`${data.kpis.sheets} feuille(s)`}
            />
            <AKpiCard
              label="Caisses déposées"
              value={`${data.kpis.smallDeposited} P · ${data.kpis.largeDeposited} G`}
              delta={`${data.kpis.validated} validée(s)`}
            />
            <AKpiCard
              label="Feuilles avec écart"
              value={String(data.kpis.varianceSheets)}
              delta={`${conformity.rate}% conformes`}
              deltaTone={data.kpis.varianceSheets > 0 ? "warning" : "success"}
            />
            <AKpiCard
              label="Manque caisses"
              value={`${data.kpis.missingSmall} P · ${data.kpis.missingLarge} G`}
              delta={money(data.kpis.missingValue, locale)}
              deltaTone={data.kpis.missingValue > 0 ? "warning" : "success"}
            />
            <AKpiCard
              label="Montant à recouvrer"
              value={money(data.kpis.recoveryDue, locale)}
              delta="retenue livreur (validées)"
              deltaTone={data.kpis.recoveryDue > 0 ? "danger" : "success"}
            />
            <AKpiCard
              label="Kilométrage"
              value={`${data.kpis.kmDriven} km`}
              delta={`moy. ${data.kpis.avgKmPerSheet} km/feuille`}
            />
            <AKpiCard
              label="Carburant"
              value={`${data.kpis.fuelLiters} L`}
              delta={money(data.kpis.fuelAmount, locale)}
            />
            <AKpiCard
              label="Consommation"
              value={`${formatIntlDecimal(data.kpis.l100, locale, 1)} L/100`}
              delta={`${formatIntlDecimal(data.kpis.pricePerLiter, locale)} TND/L`}
            />
            <AKpiCard
              label="Coût carburant / km"
              value={`${formatIntlDecimal(data.kpis.costPerKm, locale)} TND`}
              delta={`${data.kpis.kmDriven} km cumulés`}
            />
            <AKpiCard
              label="Clients servis"
              value={String(data.clients.length)}
              delta="prorata commandes livrées"
            />
            <AKpiCard
              label="Pleins Flotte"
              value={String(data.history.filter((s) => s.fuelLogId).length)}
              delta="factures fournisseur liées"
            />
            <AKpiCard
              label="Consignes clients"
              value={String(data.consignes.length)}
              delta="mouvements enregistrés"
            />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className={softPanel}>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                Conformité des feuilles
              </p>
              <DonutChart
                ariaLabel="Répartition de la conformité des feuilles"
                centerLabel={`${conformity.rate}%`}
                items={[
                  { label: "Conformes", value: conformity.conform },
                  { label: "Manque", value: conformity.missing },
                  { label: "Excès", value: conformity.excess },
                  { label: "Sans référence J-1", value: conformity.noReference },
                ]}
                formatValue={(value) => String(value)}
                emptyLabel="Aucune feuille sur la période."
              />
            </div>
            <div className={softPanel}>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                Répartition par format
              </p>
              <DonutChart
                ariaLabel="Répartition des caisses par format"
                items={[
                  { label: "Petit chargé", value: data.kpis.smallLoaded },
                  { label: "Grand chargé", value: data.kpis.largeLoaded },
                  { label: "Petit déposé", value: data.kpis.smallDeposited },
                  { label: "Grand déposé", value: data.kpis.largeDeposited },
                ]}
                formatValue={(value) => String(value)}
                emptyLabel="Aucune caisse sur la période."
              />
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className={softPanel}>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                Carburant par véhicule
              </p>
              <DonutChart
                ariaLabel="Répartition des litres par véhicule"
                centerLabel={`${data.kpis.fuelLiters} L`}
                items={data.fuelByVehicle.map((vehicle) => ({
                  label: vehicle.plate,
                  value: vehicle.liters,
                }))}
                formatValue={(value) => `${value} L`}
                emptyLabel="Aucun plein sur la période."
              />
              {data.fuelByVehicle.length > 0 ? (
                <ul className="mt-3 space-y-1 text-[11px] text-a-fg-muted">
                  {data.fuelByVehicle.map((vehicle) => (
                    <li
                      key={vehicle.vehicleId ?? "none"}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="a-mono">{vehicle.plate}</span>
                      <span className="a-mono a-tabular">
                        {vehicle.liters} L · {money(vehicle.amount, locale)} ·{" "}
                        {formatIntlDecimal(vehicle.l100, locale, 1)} L/100
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <div className={softPanel}>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                Clients servis — prorata commandes livrées
              </p>
              {data.clients.length === 0 ? (
                <AEmptyState
                  title="Aucun client"
                  description="Aucune commande livrée rattachée aux tournées du livreur sur la période."
                />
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
                    {data.clients.map((client) => (
                      <ASoftTr key={client.customerId || "unallocated"}>
                        <ASoftTd>
                          {client.customerName}
                          {client.customerCode ? (
                            <span className="ml-1 a-mono text-[10px] text-a-fg-subtle">
                              {client.customerCode}
                            </span>
                          ) : null}
                        </ASoftTd>
                        <ASoftTd numeric>{client.orders}</ASoftTd>
                        <ASoftTd numeric>{client.kmDriven}</ASoftTd>
                        <ASoftTd numeric>{client.liters}</ASoftTd>
                        <ASoftTd numeric>{money(client.amount, locale)}</ASoftTd>
                      </ASoftTr>
                    ))}
                  </tbody>
                </ASoftTable>
              )}
            </div>
          </div>

          <section className={softPanel}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[length:var(--a-text-md)] font-medium text-a-fg">
                  Feuille du jour — {todayIso()}
                </h2>
                <p className="text-[11px] text-a-fg-muted">
                  Caisses, kilométrage et carburant. La validation fige les écarts.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {today ? (
                  <ABadge tone={locked ? "success" : "warning"}>
                    {CRATE_SHEET_STATUS_LABELS[today.status]}
                  </ABadge>
                ) : (
                  <ABadge tone="neutral">À saisir</ABadge>
                )}
                {today?.source === "PORTAL" ? <ABadge tone="info">Saisie portail</ABadge> : null}
              </div>
            </div>

            {today?.source === "PORTAL" && !locked ? (
              <p className="mb-3 rounded-[var(--a-radius-md)] border border-a-info-border bg-a-info-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-info-fg">
                Saisie transmise par le livreur
                {today.portalSubmittedAt
                  ? ` le ${today.portalSubmittedAt.slice(0, 16).replace("T", " ")}`
                  : ""}{" "}
                — vérifiez puis validez.
              </p>
            ) : null}

            {locked ? (
              <p className="mb-3 text-[length:var(--a-text-sm)] text-a-fg-muted">
                Feuille validée
                {today?.validatedAt
                  ? ` le ${today.validatedAt.slice(0, 16).replace("T", " ")}`
                  : ""}{" "}
                — figée. Pour corriger, une nouvelle journée doit être ouverte.
              </p>
            ) : null}

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface px-3 py-2">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-a-fg-subtle">
                  Petit format
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Stepper
                    label="Déposées"
                    value={form.smallDeposited}
                    disabled={locked}
                    onChange={(v) => setCount("smallDeposited", v)}
                  />
                  <Stepper
                    label="Chargées"
                    value={form.smallLoaded}
                    disabled={locked}
                    onChange={(v) => setCount("smallLoaded", v)}
                  />
                </div>
              </div>
              <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface px-3 py-2">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-a-fg-subtle">
                  Grand format
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Stepper
                    label="Déposées"
                    value={form.largeDeposited}
                    disabled={locked}
                    onChange={(v) => setCount("largeDeposited", v)}
                  />
                  <Stepper
                    label="Chargées"
                    value={form.largeLoaded}
                    disabled={locked}
                    onChange={(v) => setCount("largeLoaded", v)}
                  />
                </div>
              </div>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <DecimalInput
                label="Kilométrage parcouru"
                value={form.kmDriven}
                disabled={locked}
                step="1"
                suffix="km"
                onChange={(v) => setForm((prev) => ({ ...prev, kmDriven: v }))}
              />
              <DecimalInput
                label="Carburant ajouté"
                value={form.fuelLiters}
                disabled={locked}
                step="0.001"
                suffix="L"
                onChange={(v) => setForm((prev) => ({ ...prev, fuelLiters: v }))}
              />
              <DecimalInput
                label="Montant carburant"
                value={form.fuelAmount}
                disabled={locked}
                step="0.001"
                suffix="TND"
                onChange={(v) => setForm((prev) => ({ ...prev, fuelAmount: v }))}
              />
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className={softFieldLabel}>
                  Véhicule du plein (module Flotte)
                </span>
                <select
                  className={softSelect}
                  value={form.vehicleId}
                  disabled={locked}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, vehicleId: e.target.value }))
                  }
                >
                  <option value="">— non affecté —</option>
                  {data.vehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.plate} · {vehicle.code}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-a-fg-muted">
                  {data.vehicles.length === 0
                    ? "Aucun véhicule actif dans Flotte — le carburant restera hors facture."
                    : "Affectation du livreur pré-sélectionnée, modifiable."}
                </span>
              </label>
              {today?.fuelLogId ? (
                <div className="rounded-[var(--a-radius-md)] border border-a-success-border bg-a-success-soft px-3 py-2 text-[length:var(--a-text-xs)] text-a-success-fg">
                  Plein Flotte rattaché
                  {today.vehiclePlate ? ` · ${today.vehiclePlate}` : ""} — facture
                  fournisseur créée automatiquement à la validation.
                </div>
              ) : null}
            </div>

            <div className="mt-3">
              <AField label="Note de quai" htmlFor="crates-quai-note">
                <AInput
                  id="crates-quai-note"
                  value={form.notes}
                  disabled={locked}
                  onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Caisse abîmée, manquante, retour client…"
                />
              </AField>
            </div>

            {today?.referenceDate ? (
              <p className="mt-2 text-[11px] text-a-fg-muted">
                Référence J-1 du {today.referenceDate} — petit {today.smallRefDeposited} /{" "}
                {today.smallRefLoaded}, grand {today.largeRefDeposited} /{" "}
                {today.largeRefLoaded}.
              </p>
            ) : (
              <p className="mt-2 text-[11px] text-a-fg-muted">
                Pas de feuille J-1 validée : pas d&apos;écart mesurable aujourd&apos;hui.
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!locked ? (
                <>
                  <AButton type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void save()}>
                    {busy ? "Enregistrement…" : "Enregistrer"}
                  </AButton>
                  <AButton type="button" size="sm" disabled={busy} onClick={() => void saveAndValidate()}>
                    {busy ? "Validation…" : "Valider la feuille"}
                  </AButton>
                </>
              ) : null}
            </div>
          </section>

          <section className={softPanel}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[length:var(--a-text-md)] font-medium text-a-fg">
                Historique des feuilles
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <AButton type="button" size="sm" variant="ghost" onClick={exportCsv}>
                  Exporter CSV
                </AButton>
                <AButton type="button" size="sm" variant="ghost" onClick={() => window.print()}>
                  Imprimer
                </AButton>
              </div>
            </div>
            {data.history.length === 0 ? (
              <AEmptyState
                title="Aucune feuille"
                description="Aucune feuille de caisses sur la période sélectionnée."
              />
            ) : (
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Date</ASoftTh>
                    <ASoftTh>Statut</ASoftTh>
                    <ASoftTh numeric>P déposées</ASoftTh>
                    <ASoftTh numeric>P chargées</ASoftTh>
                    <ASoftTh numeric>G déposées</ASoftTh>
                    <ASoftTh numeric>G chargées</ASoftTh>
                    <ASoftTh numeric>Écart</ASoftTh>
                    <ASoftTh numeric>Manque</ASoftTh>
                    <ASoftTh numeric>Km</ASoftTh>
                    <ASoftTh numeric>Carburant</ASoftTh>
                    <ASoftTh>Véhicule</ASoftTh>
                    <ASoftTh>Actions</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {data.history.map((sheet) => {
                    const variance = sheet.referenceDate ? varianceTotal(sheet) : null;
                    return (
                      <ASoftTr key={sheet.id}>
                        <ASoftTd>
                          <span className="a-mono">{sheet.date}</span>
                          {sheet.source === "PORTAL" ? (
                            <span className="ml-1 text-[10px] text-a-fg-subtle">portail</span>
                          ) : null}
                        </ASoftTd>
                        <ASoftTd>
                          <ABadge tone={sheet.status === "VALIDATED" ? "success" : "warning"}>
                            {CRATE_SHEET_STATUS_LABELS[sheet.status]}
                          </ABadge>
                        </ASoftTd>
                        <ASoftTd numeric>
                          {sheet.smallDeposited}
                          {sheet.referenceDate ? (
                            <span className="ml-1 text-[10px] text-a-fg-subtle">
                              ({sheet.smallRefDeposited})
                            </span>
                          ) : null}
                        </ASoftTd>
                        <ASoftTd numeric>
                          {sheet.smallLoaded}
                          {sheet.referenceDate ? (
                            <span className="ml-1 text-[10px] text-a-fg-subtle">
                              ({sheet.smallRefLoaded})
                            </span>
                          ) : null}
                        </ASoftTd>
                        <ASoftTd numeric>
                          {sheet.largeDeposited}
                          {sheet.referenceDate ? (
                            <span className="ml-1 text-[10px] text-a-fg-subtle">
                              ({sheet.largeRefDeposited})
                            </span>
                          ) : null}
                        </ASoftTd>
                        <ASoftTd numeric>
                          {sheet.largeLoaded}
                          {sheet.referenceDate ? (
                            <span className="ml-1 text-[10px] text-a-fg-subtle">
                              ({sheet.largeRefLoaded})
                            </span>
                          ) : null}
                        </ASoftTd>
                        <ASoftTd numeric>
                          {variance === null ? (
                            <span className="text-a-fg-subtle">—</span>
                          ) : (
                            <span className={variance < 0 ? "text-a-warning" : undefined}>
                              {variance > 0 ? "+" : ""}
                              {variance}
                            </span>
                          )}
                        </ASoftTd>
                        <ASoftTd numeric>
                          {sheet.missing.small + sheet.missing.large > 0 ? (
                            <span className="text-a-warning">{money(sheet.missing.value, locale)}</span>
                          ) : (
                            <span className="text-a-fg-subtle">—</span>
                          )}
                        </ASoftTd>
                        <ASoftTd numeric>{sheet.kmDriven ?? "—"}</ASoftTd>
                        <ASoftTd numeric>
                          {sheet.fuelLiters !== null ? `${sheet.fuelLiters} L` : "—"}
                        </ASoftTd>
                        <ASoftTd>
                          {sheet.vehiclePlate ? (
                            <span className="a-mono text-[11px]">
                              {sheet.vehiclePlate}
                              {sheet.fuelLogId ? (
                                <span
                                  className="ml-1 text-a-success-fg"
                                  title="Plein Flotte rattaché"
                                >
                                  ●
                                </span>
                              ) : null}
                            </span>
                          ) : (
                            <span className="text-a-fg-subtle">—</span>
                          )}
                        </ASoftTd>
                        <ASoftTd>
                          {sheet.status === "DRAFT" ? (
                            <AButton
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => void validateDraft(sheet)}
                            >
                              Valider
                            </AButton>
                          ) : (
                            <span className="text-[11px] text-a-fg-subtle">figée</span>
                          )}
                        </ASoftTd>
                      </ASoftTr>
                    );
                  })}
                </tbody>
              </ASoftTable>
            )}
          </section>

          <section className={softPanel}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[length:var(--a-text-md)] font-medium text-a-fg">
                Consignes clients
              </h2>
              <AButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  window.location.href = "/delivery/crates";
                }}
              >
                Gérer les consignes
              </AButton>
            </div>
            {data.consignes.length === 0 ? (
              <AEmptyState
                title="Aucune consigne"
                description="Aucun mouvement de caisses client rattaché à ce livreur."
              />
            ) : (
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Date</ASoftTh>
                    <ASoftTh>Client</ASoftTh>
                    <ASoftTh numeric>P livrées</ASoftTh>
                    <ASoftTh numeric>P retour</ASoftTh>
                    <ASoftTh numeric>G livrées</ASoftTh>
                    <ASoftTh numeric>G retour</ASoftTh>
                    <ASoftTh>Note</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {data.consignes.map((entry) => (
                    <ASoftTr key={entry.id}>
                      <ASoftTd>
                        <span className="a-mono">{entry.date}</span>
                      </ASoftTd>
                      <ASoftTd>
                        {entry.customerName}
                        {entry.customerCode ? (
                          <span className="ml-1 a-mono text-[10px] text-a-fg-subtle">
                            {entry.customerCode}
                          </span>
                        ) : null}
                      </ASoftTd>
                      <ASoftTd numeric>{entry.smallDelivered}</ASoftTd>
                      <ASoftTd numeric>{entry.smallReturned}</ASoftTd>
                      <ASoftTd numeric>{entry.largeDelivered}</ASoftTd>
                      <ASoftTd numeric>{entry.largeReturned}</ASoftTd>
                      <ASoftTd>{entry.notes ?? "—"}</ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
          </section>
        </div>
      </APageBody>
    </>
  );
}

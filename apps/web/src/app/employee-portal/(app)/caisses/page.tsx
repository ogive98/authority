"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AInput,
  APageBody,
  APageSection,
  AScreenHeader,
  ASkeleton,
} from "@/components/a";
import {
  fetchPortalCrates,
  submitPortalCrates,
} from "@/lib/employee-portal";
import type { CrateDriverDetail, CrateSheet } from "@/lib/delivery-crates";

type Load =
  | { kind: "loading" }
  | { kind: "ok"; data: CrateDriverDetail }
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

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function money(value: number): string {
  return `${value.toFixed(3)} TND`;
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

function CountInput({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (next: number) => void;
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
        className="a-input a-mono a-tabular h-11 w-full text-center"
      />
    </label>
  );
}

function DecimalInput({
  label,
  value,
  disabled,
  step,
  suffix,
  onChange,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  step: string;
  suffix: string;
  onChange: (next: string) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
        {label}
      </span>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={0}
          step={step}
          inputMode="decimal"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="a-input a-mono a-tabular h-11 w-full text-right"
        />
        <span className="text-[11px] text-a-fg-muted">{suffix}</span>
      </div>
    </label>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-raised px-3 py-2">
      <p className="text-[10px] font-medium uppercase tracking-wider text-a-fg-subtle">
        {label}
      </p>
      <p className="a-mono a-tabular text-[length:var(--a-text-md)] font-medium text-a-fg">
        {value}
      </p>
      {hint ? <p className="text-[10px] text-a-fg-muted">{hint}</p> : null}
    </div>
  );
}

export default function EmployeePortalCaissesPage() {
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [form, setForm] = useState<Form>({ ...EMPTY_FORM });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const res = await fetchPortalCrates(30);
    if (res.status === 401) {
      window.location.reload();
      return;
    }
    if (res.status === 403) {
      setState({
        kind: "error",
        message: "Le module Livraison n'est pas activé pour votre société.",
      });
      return;
    }
    if (!res.data) {
      setState({ kind: "error", message: "Fiche caisses indisponible." });
      return;
    }
    setState({ kind: "ok", data: res.data });
    setForm(formFromSheet(res.data.today, res.data.defaultVehicleId ?? ""));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const data = state.kind === "ok" ? state.data : null;
  const todaySheet = data?.today ?? null;
  const locked =
    todaySheet?.status === "VALIDATED" || todaySheet?.source === "OPERATOR";
  const hasFuelInput = Boolean(form.fuelLiters.trim()) || Boolean(form.fuelAmount.trim());

  async function submit() {
    if (busy || locked) return;
    if (hasFuelInput && !form.vehicleId) {
      setError("Carburant saisi : choisissez le véhicule utilisé.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const km = form.kmDriven.trim() ? Number(form.kmDriven) : undefined;
    const liters = form.fuelLiters.trim() ? Number(form.fuelLiters) : undefined;
    const amount = form.fuelAmount.trim() ? Number(form.fuelAmount) : undefined;
    const res = await submitPortalCrates({
      date: today(),
      smallDeposited: form.smallDeposited,
      smallLoaded: form.smallLoaded,
      largeDeposited: form.largeDeposited,
      largeLoaded: form.largeLoaded,
      ...(form.vehicleId ? { vehicleId: form.vehicleId } : {}),
      ...(km !== undefined && Number.isFinite(km) ? { kmDriven: Math.max(0, Math.trunc(km)) } : {}),
      ...(liters !== undefined && Number.isFinite(liters) ? { fuelLiters: Math.max(0, liters) } : {}),
      ...(amount !== undefined && Number.isFinite(amount) ? { fuelAmount: Math.max(0, amount) } : {}),
      notes: form.notes.trim() || undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice("Saisie transmise. L'opérateur doit la confirmer au quai.");
    await load();
  }

  return (
    <>
      <AScreenHeader
        kicker="Portail employé"
        title="Mes caisses"
        description="Caisses du jour, kilométrage et carburant — la validation est faite par l'opérateur au quai."
      />
      <APageBody>
        {state.kind === "loading" ? (
          <div className="space-y-3">
            <ASkeleton className="h-24 w-full" />
            <ASkeleton className="h-64 w-full" />
          </div>
        ) : null}
        {state.kind === "error" ? (
          <AErrorState message={state.message} retryable onRetry={() => void load()} />
        ) : null}

        {data ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Metric
                label="Chargées"
                value={`${data.kpis.smallLoaded} P · ${data.kpis.largeLoaded} G`}
                hint={`${data.kpis.sheets} feuille(s) sur 30 j`}
              />
              <Metric
                label="Déposées"
                value={`${data.kpis.smallDeposited} P · ${data.kpis.largeDeposited} G`}
              />
              <Metric
                label="Manque"
                value={`${data.kpis.missingSmall} P · ${data.kpis.missingLarge} G`}
                hint={money(data.kpis.missingValue)}
              />
              <Metric label="À rembourser" value={money(data.kpis.recoveryDue)} hint="feuilles validées" />
              <Metric label="Kilométrage" value={`${data.kpis.kmDriven} km`} hint={`moy. ${data.kpis.avgKmPerSheet} km/feuille`} />
              <Metric label="Carburant" value={`${data.kpis.fuelLiters} L`} hint={money(data.kpis.fuelAmount)} />
              <Metric
                label="Consommation"
                value={`${data.kpis.l100} L/100`}
                hint={`${money(data.kpis.pricePerLiter)} / L`}
              />
              <Metric
                label="Coût carburant / km"
                value={money(data.kpis.costPerKm)}
                hint="feuilles validées"
              />
              <Metric
                label="Clients servis"
                value={String(data.clients.filter((row) => row.customerId).length)}
                hint="sur 30 j, commandes livrées"
              />
            </div>

            <APageSection title={`Ma feuille du ${today()}`}>
              <div className="flex flex-wrap items-center gap-2">
                {todaySheet ? (
                  <ABadge tone={todaySheet.status === "VALIDATED" ? "success" : "warning"}>
                    {todaySheet.status === "VALIDATED" ? "Validée" : "En attente opérateur"}
                  </ABadge>
                ) : (
                  <ABadge tone="neutral">À saisir</ABadge>
                )}
                {todaySheet?.source === "OPERATOR" ? (
                  <ABadge tone="info">Saisie quai</ABadge>
                ) : null}
                {todaySheet?.vehiclePlate ? (
                  <ABadge tone={todaySheet.fuelLogId ? "success" : "neutral"}>
                    {todaySheet.vehiclePlate}
                    {todaySheet.fuelLogId ? " · plein Flotte" : ""}
                  </ABadge>
                ) : null}
              </div>

              {todaySheet?.source === "OPERATOR" && todaySheet.status !== "VALIDATED" ? (
                <p className="mt-2 rounded-[var(--a-radius-md)] border border-a-info-border bg-a-info-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-info-fg">
                  Feuille déjà saisie par le quai — contactez l&apos;opérateur pour la corriger.
                </p>
              ) : null}
              {todaySheet?.status === "VALIDATED" ? (
                <p className="mt-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Feuille validée par l&apos;opérateur
                  {todaySheet.validatedAt
                    ? ` le ${todaySheet.validatedAt.slice(0, 16).replace("T", " ")}`
                    : ""}{" "}
                  — plus modifiable.
                </p>
              ) : null}

              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface px-3 py-2">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-a-fg-subtle">
                    Petit format
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <CountInput
                      label="Déposées"
                      value={form.smallDeposited}
                      disabled={locked}
                      onChange={(v) => setForm((prev) => ({ ...prev, smallDeposited: v }))}
                    />
                    <CountInput
                      label="Chargées"
                      value={form.smallLoaded}
                      disabled={locked}
                      onChange={(v) => setForm((prev) => ({ ...prev, smallLoaded: v }))}
                    />
                  </div>
                </div>
                <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface px-3 py-2">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-a-fg-subtle">
                    Grand format
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <CountInput
                      label="Déposées"
                      value={form.largeDeposited}
                      disabled={locked}
                      onChange={(v) => setForm((prev) => ({ ...prev, largeDeposited: v }))}
                    />
                    <CountInput
                      label="Chargées"
                      value={form.largeLoaded}
                      disabled={locked}
                      onChange={(v) => setForm((prev) => ({ ...prev, largeLoaded: v }))}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <DecimalInput
                  label="Km parcourus"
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

              <label className="mt-3 block space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                  Véhicule du plein (module Flotte)
                </span>
                <select
                  value={form.vehicleId}
                  disabled={locked}
                  onChange={(e) => setForm((prev) => ({ ...prev, vehicleId: e.target.value }))}
                  className="a-input h-11 w-full"
                >
                  <option value="">— Aucun véhicule —</option>
                  {data.vehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.plate} · {vehicle.code}
                    </option>
                  ))}
                </select>
                <span className="block text-[10px] text-a-fg-muted">
                  {data.defaultVehicleId
                    ? "Véhicule affecté pré-sélectionné — modifiable. Le plein est créé au module Flotte puis facturé en comptabilité à la validation."
                    : "Aucune affectation Flotte ouverte. Choisissez le véhicule utilisé : le plein sera créé et facturé à la validation."}
                </span>
              </label>
              {hasFuelInput ? (
                <p
                  className={
                    form.vehicleId
                      ? "mt-2 text-[10px] text-a-fg-muted"
                      : "mt-2 rounded-[var(--a-radius-md)] border border-a-warning-border bg-a-warning-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-warning-fg"
                  }
                >
                  {form.vehicleId
                    ? "Carburant saisi : un plein Flotte sera créé et facturé à la validation."
                    : "Carburant saisi : sélectionnez le véhicule pour créer le plein Flotte."}
                </p>
              ) : null}

              <label className="mt-3 block space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wider text-a-fg-subtle">
                  Observation
                </span>
                <AInput
                  value={form.notes}
                  disabled={locked}
                  onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Caisse abîmée, retour client…"
                />
              </label>

              {error ? (
                <p className="mt-2 rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
                  {error}
                </p>
              ) : null}
              {notice ? (
                <p className="mt-2 rounded-[var(--a-radius-md)] bg-a-success-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-success-fg">
                  {notice}
                </p>
              ) : null}

              {!locked ? (
                <div className="mt-3">
                  <AButton type="button" size="sm" disabled={busy} onClick={() => void submit()}>
                    {busy ? "Envoi…" : "Envoyer ma saisie"}
                  </AButton>
                </div>
              ) : null}
            </APageSection>

            <APageSection title="Mes dernières feuilles">
              {data.history.length === 0 ? (
                <AEmptyState
                  title="Aucune feuille"
                  description="Aucune feuille de caisses enregistrée sur les 30 derniers jours."
                />
              ) : (
                <ul className="divide-y divide-a-border">
                  {data.history.slice(0, 10).map((sheet) => (
                    <li key={sheet.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div>
                        <p className="a-mono text-[length:var(--a-text-sm)] text-a-fg">{sheet.date}</p>
                        <p className="text-[11px] text-a-fg-muted">
                          Chargées {sheet.smallLoaded} P · {sheet.largeLoaded} G — déposées{" "}
                          {sheet.smallDeposited} P · {sheet.largeDeposited} G
                          {sheet.kmDriven !== null ? ` — ${sheet.kmDriven} km` : ""}
                          {sheet.vehiclePlate ? ` — ${sheet.vehiclePlate}` : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {sheet.missing.value > 0 ? (
                          <ABadge tone="warning">manque {money(sheet.missing.value)}</ABadge>
                        ) : null}
                        <ABadge tone={sheet.status === "VALIDATED" ? "success" : "warning"}>
                          {sheet.status === "VALIDATED" ? "Validée" : "Attente"}
                        </ABadge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </APageSection>

            <APageSection title="Mes consignes clients">
              {data.consignes.length === 0 ? (
                <AEmptyState
                  title="Aucune consigne"
                  description="Aucun mouvement de caisses client à votre nom."
                />
              ) : (
                <ul className="divide-y divide-a-border">
                  {data.consignes.slice(0, 10).map((entry) => (
                    <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div>
                        <p className="text-[length:var(--a-text-sm)] text-a-fg">{entry.customerName}</p>
                        <p className="a-mono text-[11px] text-a-fg-muted">{entry.date}</p>
                      </div>
                      <p className="text-[11px] text-a-fg-muted">
                        Livrées {entry.smallDelivered} P · {entry.largeDelivered} G — retours{" "}
                        {entry.smallReturned} P · {entry.largeReturned} G
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </APageSection>

            <APageSection title="Mes clients servis — carburant (prorata commandes)">
              {data.clients.length === 0 ? (
                <AEmptyState
                  title="Aucun client servi"
                  description="Aucune commande livrée rattachée à vos tournées validées sur 30 jours."
                />
              ) : (
                <ul className="divide-y divide-a-border">
                  {data.clients.slice(0, 10).map((row) => (
                    <li
                      key={row.customerId || "unallocated"}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div>
                        <p className="text-[length:var(--a-text-sm)] text-a-fg">{row.customerName}</p>
                        <p className="a-mono text-[11px] text-a-fg-muted">
                          {row.customerCode ? `${row.customerCode} · ` : ""}
                          {row.orders} commande(s) livrée(s)
                        </p>
                      </div>
                      <p className="text-[11px] text-a-fg-muted">
                        {row.kmDriven} km — {row.liters} L — {money(row.amount)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </APageSection>
          </div>
        ) : null}
      </APageBody>
    </>
  );
}

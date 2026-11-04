"use client";

import { useEffect, useState } from "react";
import {
  AButton,
  ADrawer,
  AField,
  AFormSection,
  AInput,
} from "@/components/a";
import { softSelect } from "@/lib/d294-ui";
import {
  createVehicleLog,
  fetchFuelCards,
  type FleetFuelCard,
} from "@/lib/fleet";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";
import { useUiT } from "@/lib/i18n/route-labels";

type FillForm = {
  odometerKm: string;
  liters: string;
  amountTnd: string;
  station: string;
  cardId: string;
  vatRatePct: string;
};

function parseAmount(value: string): number | null | undefined {
  const text = value.trim().replace(",", ".");
  if (!text) return undefined;
  if (!/^\d+(?:\.\d{1,3})?$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) && number <= 999999999999 ? number : null;
}

/**
 * Drawer "Saisir un plein" — posts a FUEL log; the API books the AP bill in
 * the background (expense + deductible VAT + supplier debt).
 */
export function FuelFillDrawer({
  vehicleId,
  vehicleCode,
  defaultOccurredAt,
  defaultOdometerKm,
  onSaved,
}: {
  vehicleId: string;
  vehicleCode: string;
  /** ISO date-time for the fill (defaults to now). */
  defaultOccurredAt?: string;
  defaultOdometerKm?: string | null;
  onSaved: () => void;
}) {
  const { t } = useUiT();
  const [open, setOpen] = useState(false);
  const [cards, setCards] = useState<FleetFuelCard[]>([]);
  const [form, setForm] = useState<FillForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const res = await fetchFuelCards({ status: "ACTIVE" });
      setCards(res.ok ? res.data.items : []);
    })();
  }, [open]);

  function reset() {
    setForm({
      odometerKm: defaultOdometerKm ?? "",
      liters: "",
      amountTnd: "",
      station: "",
      cardId: "",
      vatRatePct: "19",
    });
    setError(null);
    setInfo(null);
  }

  async function onSave() {
    if (!form) return;
    const odometer = parseAmount(form.odometerKm);
    if (odometer === undefined || odometer === null || odometer < 0) {
      setError(t("renseignez un kilométrage valide."));
      return;
    }
    const liters = parseAmount(form.liters);
    if (liters === undefined || liters === null || liters <= 0) {
      setError(t("renseignez un volume valide en litres."));
      return;
    }
    const amount = parseAmount(form.amountTnd);
    if (amount === undefined || amount === null || amount <= 0) {
      setError(t("renseignez un montant valide."));
      return;
    }
    const vat = parseAmount(form.vatRatePct);
    if (vat === null) {
      setError(t("TVA invalide (ex. 19)."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await createVehicleLog(vehicleId, {
        kind: "FUEL",
        fuelFillType: "FULL",
        occurredAt: defaultOccurredAt ?? new Date().toISOString(),
        odometerKm: odometer,
        liters,
        amountTnd: amount,
        fuelStation: form.station.trim() || undefined,
        fuelCardId: form.cardId || undefined,
        vatRatePct: vat ?? 19,
      });
      if (!res.ok) {
        setError(res.code ? `${res.code} — ${res.message}` : res.message);
        return;
      }
      setInfo(
        t(
          "Plein enregistré — la facture fournisseur a été générée automatiquement.",
        ),
      );
      setTimeout(() => {
        setOpen(false);
        onSaved();
      }, 900);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AButton
        type="button"
        size="sm"
        variant="secondary"
        onClick={() => {
          reset();
          setOpen(true);
        }}
      >
        {t("Saisir un plein")}
      </AButton>
      <ADrawer
        open={open}
        onOpenChange={setOpen}
        title={`${t("Saisir un plein")} · ${vehicleCode}`}
      >
        {form && (
          <div className="space-y-5 p-4">
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              {t(
                "Le plein est comptabilisé automatiquement : dépense, TVA déductible et dette fournisseur.",
              )}
            </p>
            {error && (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {error}
              </p>
            )}
            {info && (
              <p className="text-[length:var(--a-text-sm)] text-a-success">
                {info}
              </p>
            )}
            <AFormSection title={t("Plein")}>
              <AField label={t("Compteur (km)")}>
                <AInput
                  value={form.odometerKm}
                  onChange={(e) =>
                    setForm({ ...form, odometerKm: e.target.value })
                  }
                />
              </AField>
              <AField label={t("Litres")}>
                <AInput
                  value={form.liters}
                  onChange={(e) => setForm({ ...form, liters: e.target.value })}
                  placeholder="40"
                />
              </AField>
              <AField label={t("Montant (TND)")}>
                <AInput
                  value={form.amountTnd}
                  onChange={(e) =>
                    setForm({ ...form, amountTnd: e.target.value })
                  }
                  placeholder="95.2"
                />
              </AField>
            </AFormSection>
            <AFormSection title={t("Origine du plein")}>
              <AField label={t("Station")}>
                <AInput
                  value={form.station}
                  onChange={(e) =>
                    setForm({ ...form, station: e.target.value })
                  }
                  placeholder={t("Ex. Station Centre")}
                />
              </AField>
              <AField label={t("Carte carburant")}>
                <select
                  className={softSelect}
                  value={form.cardId}
                  onChange={(e) => setForm({ ...form, cardId: e.target.value })}
                >
                  <option value="">{t("Sans carte")}</option>
                  {cards.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.label} · ···{card.last4}
                      {card.holder ? ` — ${card.holder.employeeName}` : ""}
                    </option>
                  ))}
                </select>
              </AField>
              <AField label={t("TVA (%)")}>
                <AInput
                  value={form.vatRatePct}
                  onChange={(e) =>
                    setForm({ ...form, vatRatePct: e.target.value })
                  }
                  placeholder="19"
                />
              </AField>
            </AFormSection>
            <div className="flex justify-end gap-2 pt-2">
              <AButton
                type="button"
                variant="secondary"
                onClick={() => setOpen(false)}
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
    </>
  );
}

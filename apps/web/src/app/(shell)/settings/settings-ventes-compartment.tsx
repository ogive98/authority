"use client";

import { AButton, AErrorState, AInput } from "@/components/a";
import { PrefsToggleRow } from "@/components/settings/prefs-toggle-row";
import { softPanel } from "@/lib/d294-ui";

type Props = {
  salesReserve: boolean;
  setSalesReserve: (value: boolean) => void;
  salesAutoConfirm: boolean;
  setSalesAutoConfirm: (value: boolean) => void;
  salesRequireDate: boolean;
  setSalesRequireDate: (value: boolean) => void;
  salesAllowManualPrice: boolean;
  setSalesAllowManualPrice: (value: boolean) => void;
  salesDefaultCurrency: string;
  setSalesDefaultCurrency: (value: string) => void;
  invLotHour: string;
  setInvLotHour: (value: string) => void;
  invLotTz: string;
  setInvLotTz: (value: string) => void;
  ventesBusy: boolean;
  ventesMsg: string | null;
  ventesError: string | null;
  savedFlash: boolean;
  onSaveVentes: () => void;
};

/** Compartiment « ventes » — paramètres ventes + lots journaliers stock. */
export function SettingsVentesCompartment({
  salesReserve,
  setSalesReserve,
  salesAutoConfirm,
  setSalesAutoConfirm,
  salesRequireDate,
  setSalesRequireDate,
  salesAllowManualPrice,
  setSalesAllowManualPrice,
  salesDefaultCurrency,
  setSalesDefaultCurrency,
  invLotHour,
  setInvLotHour,
  invLotTz,
  setInvLotTz,
  ventesBusy,
  ventesMsg,
  ventesError,
  savedFlash,
  onSaveVentes,
}: Props) {
  return (
    <section className={`${softPanel} max-w-xl space-y-6`}>
      <div>
        <h2 className="text-[length:var(--a-text-md)] font-medium text-a-accent">
          Ventes
        </h2>
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Paramètres opérationnels déjà consommés par le module
          Ventes. Aucun taux fiscal inventé ici.
        </p>
        <PrefsToggleRow
          title="Réserver le stock à la confirmation"
          description="À la confirmation commande, réserve automatiquement le stock (sales.reserve_on_confirm)."
          checked={salesReserve}
          onCheckedChange={setSalesReserve}
        />
        <PrefsToggleRow
          title="Auto-confirmer à la création"
          description="Après création d’un brouillon, enchaîne confirm+réserve (sales.auto_confirm_on_create)."
          checked={salesAutoConfirm}
          onCheckedChange={setSalesAutoConfirm}
        />
        <PrefsToggleRow
          title="Date de livraison demandée obligatoire"
          description="Refuse la prise de commande sans date demandée (sales.require_requested_date)."
          checked={salesRequireDate}
          onCheckedChange={setSalesRequireDate}
        />
        <PrefsToggleRow
          title="Prix unitaire manuel autorisé"
          description="Autorise la saisie manuelle du prix ligne (V0 sans moteur tarifaire)."
          checked={salesAllowManualPrice}
          onCheckedChange={setSalesAllowManualPrice}
        />
        <label className="mt-3 block space-y-1">
          <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            Devise par défaut{" "}
            <span className="a-mono">sales.default_currency</span>
          </span>
          <AInput
            value={salesDefaultCurrency}
            onChange={(e) => setSalesDefaultCurrency(e.target.value)}
            className="a-mono max-w-[8rem]"
            placeholder="TND"
          />
        </label>
      </div>
      <div>
        <h2 className="text-[length:var(--a-text-md)] font-medium text-a-accent">
          Stock — lots journaliers
        </h2>
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Heure de génération des lots fromage (scheduler D100).
          Fuseau = Africa/Tunis par défaut.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Heure (0–23)
            </span>
            <AInput
              type="number"
              min={0}
              max={23}
              value={invLotHour}
              onChange={(e) => setInvLotHour(e.target.value)}
              className="a-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Fuseau
            </span>
            <AInput
              value={invLotTz}
              onChange={(e) => setInvLotTz(e.target.value)}
              className="a-mono"
            />
          </label>
        </div>
      </div>
      <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
        Mapping GL ventes = compartiment Comptabilité (
        <span className="a-mono">accounting.gl.sales_journal</span>
        ).
      </p>
      {ventesError ? <AErrorState message={ventesError} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <AButton
          type="button"
          size="sm"
          variant="primary"
          disabled={ventesBusy}
          onClick={() => void onSaveVentes()}
        >
          {ventesBusy
            ? "…"
            : savedFlash
              ? "Enregistré"
              : "Enregistrer"}
        </AButton>
        {ventesMsg ? (
          <p className="text-[length:var(--a-text-xs)] text-a-success">
            {ventesMsg}
          </p>
        ) : null}
      </div>
    </section>
  );
}

"use client";

import type { Dispatch, SetStateAction } from "react";
import { AButton, AErrorState, AInput } from "@/components/a";
import { GL_MAPPING_KEYS } from "@/lib/accounting";
import { softPanel } from "@/lib/d294-ui";

export type GlMapForm = {
  ar: string;
  bank: string;
  revenue: string;
  vat: string;
  fodec: string;
  timbre: string;
  ap: string;
  expense: string;
  bankFee: string;
  ras: string;
  vatInput: string;
  salesJournal: string;
  bankJournal: string;
  purchasesJournal: string;
};

type Props = {
  glDraft: GlMapForm;
  setGlDraft: Dispatch<SetStateAction<GlMapForm>>;
  glBusy: boolean;
  glMsg: string | null;
  glError: string | null;
  savedFlash: boolean;
  onSaveGlMapping: () => void;
  loadGlMapping: () => Promise<void>;
};

/** Compartiment « comptabilité » — mapping Finance→GL (comptes + journaux). */
export function SettingsComptabiliteCompartment({
  glDraft,
  setGlDraft,
  glBusy,
  glMsg,
  glError,
  savedFlash,
  onSaveGlMapping,
  loadGlMapping,
}: Props) {
  return (
    <section className={`${softPanel} max-w-xl`}>
      <h2 className="text-[length:var(--a-text-md)] font-medium text-a-accent">
        Mapping Finance→GL
      </h2>
      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
        Comptes et journaux pour le pont Finance → comptabilité.
        bank_fee, RAS GL, TVA déductible AP, FODEC et timbre fiscal
        vides jusqu’à saisie humaine.
      </p>
      {glError ? (
        <AErrorState
          message={glError}
          retryable
          onRetry={() => void loadGlMapping()}
        />
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["ar", "Clients (AR)", GL_MAPPING_KEYS.ar],
            ["bank", "Banque", GL_MAPPING_KEYS.bank],
            ["revenue", "Produits", GL_MAPPING_KEYS.revenue],
            ["vat", "TVA", GL_MAPPING_KEYS.vat],
            ["fodec", "FODEC collecté", GL_MAPPING_KEYS.fodec],
            ["timbre", "Timbre fiscal", GL_MAPPING_KEYS.timbre],
            ["ap", "Fournisseurs (AP)", GL_MAPPING_KEYS.ap],
            ["expense", "Achats / charges", GL_MAPPING_KEYS.expense],
            ["bankFee", "Frais bancaires", GL_MAPPING_KEYS.bankFee],
            ["ras", "RAS à payer (GL)", GL_MAPPING_KEYS.ras],
            [
              "vatInput",
              "TVA déductible (AP)",
              GL_MAPPING_KEYS.vatInput,
            ],
            [
              "salesJournal",
              "Journal ventes",
              GL_MAPPING_KEYS.salesJournal,
            ],
            [
              "bankJournal",
              "Journal banque",
              GL_MAPPING_KEYS.bankJournal,
            ],
            [
              "purchasesJournal",
              "Journal achats",
              GL_MAPPING_KEYS.purchasesJournal,
            ],
          ] as const
        ).map(([field, label, key]) => (
          <label key={field} className="block space-y-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              {label}{" "}
              <span className="a-mono text-a-fg-subtle">{key}</span>
            </span>
            <AInput
              value={glDraft[field]}
              onChange={(e) =>
                setGlDraft((d) => ({
                  ...d,
                  [field]: e.target.value,
                }))
              }
              className="a-mono"
              placeholder={
                field === "bankFee" ||
                field === "ras" ||
                field === "vatInput" ||
                field === "fodec" ||
                field === "timbre"
                  ? "Vide jusqu’à saisie"
                  : undefined
              }
            />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <AButton
          type="button"
          size="sm"
          variant="primary"
          disabled={glBusy}
          onClick={() => void onSaveGlMapping()}
        >
          {glBusy ? "…" : savedFlash ? "Enregistré" : "Enregistrer"}
        </AButton>
        {glMsg ? (
          <p className="text-[length:var(--a-text-xs)] text-a-success">
            {glMsg}
          </p>
        ) : null}
      </div>
    </section>
  );
}

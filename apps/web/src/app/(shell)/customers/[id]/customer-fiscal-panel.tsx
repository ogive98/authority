"use client";

import { useCallback, useState } from "react";
import {
  ABadge,
  AButton,
  AInput,
  APageSection,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  ASwitch,
} from "@/components/a";
import {
  deleteCustomerFiscalOverride,
  fetchCustomerFiscal,
  FISCAL_OVERRIDE_LABELS,
  upsertCustomerFiscalOverride,
  upsertCustomerFiscalProfile,
  type CustomerFiscal,
  type FiscalOverrideMode,
} from "@/lib/customers";
import { softSelect } from "@/lib/d294-ui";

function vatLiableSelect(value: boolean | null): "" | "true" | "false" {
  if (value === true) return "true";
  if (value === false) return "false";
  return "";
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
        {label}
      </span>
      {children}
    </label>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[length:var(--a-text-sm)] text-a-fg">{label}</span>
      <ASwitch size="sm" label={label} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function useCustomerFiscal(customerId: string) {
  const [fiscal, setFiscal] = useState<CustomerFiscal | null>(null);
  const [fiscalError, setFiscalError] = useState<string | null>(null);
  const [fiscalBusy, setFiscalBusy] = useState(false);
  const [fiscalRegime, setFiscalRegime] = useState("");
  const [fiscalStatus, setFiscalStatus] = useState("");
  const [fiscalCategory, setFiscalCategory] = useState("");
  const [vatLiable, setVatLiable] = useState<"" | "true" | "false">("");
  const [withholdingArEnabled, setWithholdingArEnabled] = useState(false);
  const [fiscalNotes, setFiscalNotes] = useState("");
  const [overrideTaxCodeId, setOverrideTaxCodeId] = useState("");
  const [overrideMode, setOverrideMode] =
    useState<FiscalOverrideMode>("NEVER");
  const [overrideJustification, setOverrideJustification] = useState("");
  const [overrideReference, setOverrideReference] = useState("");

  const applyFiscalLocal = useCallback((data: CustomerFiscal) => {
    setFiscal(data);
    setFiscalRegime(data.profile.fiscalRegime ?? "");
    setFiscalStatus(data.profile.fiscalStatus ?? "");
    setFiscalCategory(data.profile.fiscalCategory ?? "");
    setVatLiable(vatLiableSelect(data.profile.vatLiable));
    setWithholdingArEnabled(data.profile.withholdingArEnabled);
    setFiscalNotes(data.profile.notes ?? "");
    setFiscalError(null);
  }, []);

  const applyFiscalResult = useCallback(
    (result: Awaited<ReturnType<typeof fetchCustomerFiscal>>) => {
      if (result.ok) {
        applyFiscalLocal(result.data);
      } else {
        setFiscal(null);
        setFiscalError(result.message);
      }
    },
    [applyFiscalLocal],
  );

  async function onSaveFiscalProfile() {
    if (!fiscal) return;
    setFiscalBusy(true);
    setFiscalError(null);
    const res = await upsertCustomerFiscalProfile(customerId, {
      fiscalRegime: fiscalRegime.trim() || null,
      fiscalStatus: fiscalStatus.trim() || null,
      fiscalCategory: fiscalCategory.trim() || null,
      vatLiable: vatLiable === "" ? null : vatLiable === "true",
      withholdingArEnabled,
      notes: fiscalNotes.trim() || null,
      version: fiscal.profile.version,
    });
    setFiscalBusy(false);
    if (!res.ok) {
      setFiscalError(res.message);
      return;
    }
    applyFiscalLocal(res.data);
  }

  async function onSaveFiscalOverride() {
    if (!overrideTaxCodeId) {
      setFiscalError("Choisissez un code fiscal.");
      return;
    }
    if (
      overrideMode !== "AUTO" &&
      !overrideJustification.trim()
    ) {
      setFiscalError(
        "Justification obligatoire pour Toujours / Jamais / Confirmer.",
      );
      return;
    }
    setFiscalBusy(true);
    setFiscalError(null);
    const res = await upsertCustomerFiscalOverride(customerId, {
      taxCodeId: overrideTaxCodeId,
      mode: overrideMode,
      justification: overrideJustification.trim() || null,
      reference: overrideReference.trim() || null,
    });
    setFiscalBusy(false);
    if (!res.ok) {
      setFiscalError(res.message);
      return;
    }
    applyFiscalLocal(res.data);
    setOverrideTaxCodeId("");
    setOverrideJustification("");
    setOverrideReference("");
  }

  async function onDeleteFiscalOverride(taxCodeId: string) {
    setFiscalBusy(true);
    setFiscalError(null);
    const res = await deleteCustomerFiscalOverride(customerId, taxCodeId);
    setFiscalBusy(false);
    if (!res.ok) {
      setFiscalError(res.message);
      return;
    }
    applyFiscalLocal(res.data);
  }

  return {
    applyFiscalResult,
    fiscal,
    fiscalError,
    fiscalBusy,
    fiscalRegime,
    setFiscalRegime,
    fiscalStatus,
    setFiscalStatus,
    fiscalCategory,
    setFiscalCategory,
    vatLiable,
    setVatLiable,
    withholdingArEnabled,
    setWithholdingArEnabled,
    fiscalNotes,
    setFiscalNotes,
    overrideTaxCodeId,
    setOverrideTaxCodeId,
    overrideMode,
    setOverrideMode,
    overrideJustification,
    setOverrideJustification,
    overrideReference,
    setOverrideReference,
    onSaveFiscalProfile,
    onSaveFiscalOverride,
    onDeleteFiscalOverride,
  };
}

export function CustomerFiscalPanel({
  model,
}: {
  model: ReturnType<typeof useCustomerFiscal>;
}) {
  const {
    fiscal,
    fiscalError,
    fiscalBusy,
    fiscalRegime,
    setFiscalRegime,
    fiscalStatus,
    setFiscalStatus,
    fiscalCategory,
    setFiscalCategory,
    vatLiable,
    setVatLiable,
    withholdingArEnabled,
    setWithholdingArEnabled,
    fiscalNotes,
    setFiscalNotes,
    overrideTaxCodeId,
    setOverrideTaxCodeId,
    overrideMode,
    setOverrideMode,
    overrideJustification,
    setOverrideJustification,
    overrideReference,
    setOverrideReference,
    onSaveFiscalProfile,
    onSaveFiscalOverride,
    onDeleteFiscalOverride,
  } = model;

  return (
    <APageSection
      title="Fiscalité"
      description="Profil client et dérogations par code. Les taux restent dans Fiscalité / Préférences — jamais inventés ici. NEVER = exonération justifiée, pas un contournement."
    >
      {fiscalError ? (
        <p className="mb-3 text-[length:var(--a-text-sm)] text-a-danger">
          {fiscalError}
        </p>
      ) : null}
      {!fiscal ? (
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Profil fiscal indisponible.
        </p>
      ) : (
        <div className="space-y-4">
          <dl className="grid gap-3 text-[length:var(--a-text-sm)] sm:grid-cols-2">
            <div>
              <dt className="text-a-fg-muted">MF (pièce d’identité)</dt>
              <dd className="a-mono">{fiscal.taxId ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-a-fg-muted">RAS clients (AR)</dt>
              <dd className="text-a-fg-muted">
                Architecture seulement — non appliqué à la facture (D246). RAS
                auto = fournisseurs (AP), plus tard.
              </dd>
            </div>
          </dl>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Régime">
              <AInput
                value={fiscalRegime}
                onChange={(e) => setFiscalRegime(e.target.value)}
                placeholder="réel, forfait…"
              />
            </Field>
            <Field label="Statut fiscal">
              <AInput
                value={fiscalStatus}
                onChange={(e) => setFiscalStatus(e.target.value)}
              />
            </Field>
            <Field label="Catégorie">
              <AInput
                value={fiscalCategory}
                onChange={(e) => setFiscalCategory(e.target.value)}
              />
            </Field>
            <Field label="Assujetti TVA">
              <select
                className={softSelect}
                value={vatLiable}
                onChange={(e) =>
                  setVatLiable(e.target.value as "" | "true" | "false")
                }
              >
                <option value="">Non renseigné</option>
                <option value="true">Assujetti</option>
                <option value="false">Non assujetti</option>
              </select>
            </Field>
          </div>
          <ToggleRow
            label="RAS sur factures clients (AR)"
            checked={withholdingArEnabled}
            onChange={setWithholdingArEnabled}
          />
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            Si activé + Prefs tax.ras VALIDATED : à l’émission facture, une
            retenue CALCULATED est créée dans TEJ Center (montants facture
            inchangés).
          </p>
          <Field label="Notes">
            <AInput
              value={fiscalNotes}
              onChange={(e) => setFiscalNotes(e.target.value)}
            />
          </Field>
          <AButton
            type="button"
            size="sm"
            disabled={fiscalBusy}
            onClick={() => void onSaveFiscalProfile()}
          >
            Enregistrer le fiscal
          </AButton>

          <div>
            <p className="mb-2 text-[length:var(--a-text-sm)] font-medium">
              Dérogations par code
            </p>
            {fiscal.overrides.length === 0 ? (
              <p className="mb-3 text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucune dérogation — le moteur applique les règles ACTIVE.
              </p>
            ) : (
              <ASoftTable wrapClassName="mb-3">
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Code</ASoftTh>
                    <ASoftTh>Mode</ASoftTh>
                    <ASoftTh>Justification</ASoftTh>
                    <ASoftTh>Actions</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {fiscal.overrides.map((row) => (
                    <ASoftTr key={row.id}>
                      <ASoftTd>
                        <span className="a-mono">{row.taxCode}</span>
                        <span className="text-a-fg-muted">
                          {" "}
                          · {row.taxLabel}
                        </span>
                      </ASoftTd>
                      <ASoftTd>
                        <ABadge tone="neutral">
                          {FISCAL_OVERRIDE_LABELS[row.mode]}
                        </ABadge>
                      </ASoftTd>
                      <ASoftTd>{row.justification ?? "—"}</ASoftTd>
                      <ASoftTd>
                        <AButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={fiscalBusy}
                          onClick={() =>
                            void onDeleteFiscalOverride(row.taxCodeId)
                          }
                        >
                          Auto
                        </AButton>
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
            <div className="grid gap-2 lg:grid-cols-[1fr_10rem_1fr_auto]">
              <select
                className={softSelect}
                aria-label="Code fiscal de la dérogation"
                value={overrideTaxCodeId}
                onChange={(e) => setOverrideTaxCodeId(e.target.value)}
              >
                <option value="">Code fiscal…</option>
                {fiscal.availableCodes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.label} ({c.status})
                  </option>
                ))}
              </select>
              <select
                className={softSelect}
                aria-label="Mode de la dérogation"
                value={overrideMode}
                onChange={(e) =>
                  setOverrideMode(e.target.value as FiscalOverrideMode)
                }
              >
                {(
                  Object.keys(FISCAL_OVERRIDE_LABELS) as FiscalOverrideMode[]
                )
                  .filter((m) => m !== "AUTO")
                  .map((m) => (
                    <option key={m} value={m}>
                      {FISCAL_OVERRIDE_LABELS[m]}
                    </option>
                  ))}
              </select>
              <AInput
                value={overrideJustification}
                onChange={(e) => setOverrideJustification(e.target.value)}
                aria-label="Justification de la dérogation"
                placeholder="Justification"
              />
              <AButton
                type="button"
                size="sm"
                disabled={fiscalBusy || !overrideTaxCodeId}
                onClick={() => void onSaveFiscalOverride()}
              >
                Appliquer
              </AButton>
            </div>
            <AInput
              className="mt-2"
              value={overrideReference}
              onChange={(e) => setOverrideReference(e.target.value)}
              aria-label="Référence de la décision"
              placeholder="Référence (décision, certificat…)"
            />
          </div>
        </div>
      )}
    </APageSection>
  );
}

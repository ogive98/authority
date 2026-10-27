"use client";

import { AInput } from "@/components/a";
import { softSelect } from "@/lib/d294-ui";
import type { SupplierPriceInput } from "@/lib/suppliers";
import type { TaxCode } from "@/lib/tax";

export function SupplierPriceFields({
  value,
  onChange,
  disabled,
  taxes,
}: {
  value: SupplierPriceInput;
  onChange: (value: SupplierPriceInput) => void;
  disabled: boolean;
  taxes: TaxCode[];
}) {
  return (
    <div className="space-y-3">
      <label className="block">
        Prix unitaire (TND)
        <AInput
          required
          inputMode="decimal"
          maxLength={19}
          disabled={disabled}
          value={value.unitPrice}
          onChange={(e) => onChange({ ...value, unitPrice: e.target.value })}
        />
      </label>
      <label className="block">
        Base du prix
        <select
          className={softSelect}
          disabled={disabled}
          value={value.priceBasis}
          onChange={(e) =>
            onChange({ ...value, priceBasis: e.target.value as "HT" | "TTC" })
          }
        >
          <option value="HT">HT</option>
          <option value="TTC">TTC</option>
        </select>
      </label>
      <label className="block">
        Unité du produit
        <AInput readOnly value={value.uom} />
      </label>
      <label className="block">
        Date d’effet
        <AInput
          required
          type="date"
          disabled={disabled}
          value={value.validFrom}
          onChange={(e) => onChange({ ...value, validFrom: e.target.value })}
        />
      </label>
      <label className="block">
        Code TVA applicable
        <select
          className={softSelect}
          required
          disabled={disabled}
          value={value.taxCodeId}
          onChange={(e) => onChange({ ...value, taxCodeId: e.target.value })}
        >
          <option value="">Choisir la TVA, y compris à taux zéro</option>
          {taxes.map((tax) => (
            <option key={tax.id} value={tax.id}>
              {tax.code} — {tax.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

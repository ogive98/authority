"use client";

import { useState } from "react";
import {
  ABadge,
  AButton,
  ADrawer,
  AInput,
  APageSection,
  ASwitch,
  useAConfirm,
} from "@/components/a";
import {
  ADDRESS_TYPE_LABELS,
  createCustomerAddress,
  deleteCustomerAddress,
  type Customer,
  type CustomerAddressType,
} from "@/lib/customers";
import { softSelect } from "@/lib/d294-ui";

const ADDRESS_TYPES = Object.keys(
  ADDRESS_TYPE_LABELS,
) as CustomerAddressType[];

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
      <ASwitch
        size="sm"
        label={label}
        checked={checked}
        onCheckedChange={onChange}
      />
    </div>
  );
}

const EMPTY_FORM = {
  type: "SHIPPING" as CustomerAddressType,
  label: "",
  line1: "",
  line2: "",
  city: "",
  governorate: "",
  postalCode: "",
  instructions: "",
  contactName: "",
  contactPhone: "",
  isPrimary: false,
};

export function CustomerAddressesSection({
  customer,
  busy,
  setBusy,
  onChanged,
  onActionError,
}: {
  customer: Customer;
  busy: boolean;
  setBusy: (v: boolean) => void;
  onChanged: () => Promise<void>;
  onActionError: (message: string | null) => void;
}) {
  const [confirm, confirmElement] = useAConfirm();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);

  const addresses = customer.addresses ?? [];

  async function onAdd() {
    if (!form.line1.trim()) {
      setError("Adresse (ligne 1) requise.");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await createCustomerAddress(customer.id, {
      type: form.type,
      label: form.label.trim() || undefined,
      line1: form.line1.trim(),
      line2: form.line2.trim() || undefined,
      city: form.city.trim() || undefined,
      governorate: form.governorate.trim() || undefined,
      postalCode: form.postalCode.trim() || undefined,
      instructions: form.instructions.trim() || undefined,
      contactName: form.contactName.trim() || undefined,
      contactPhone: form.contactPhone.trim() || undefined,
      isPrimary: form.isPrimary,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setOpen(false);
    setForm(EMPTY_FORM);
    await onChanged();
  }

  async function onRemove(addressId: string) {
    const ok = await confirm({
      risk: "generic",
      title: "Archiver cette adresse ?",
      consequence: "L’adresse sera archivée et retirée de la liste active.",
      confirmLabel: "Archiver",
    });
    if (!ok) return;
    setBusy(true);
    const res = await deleteCustomerAddress(customer.id, addressId);
    setBusy(false);
    if (!res.ok) {
      onActionError(res.message);
      return;
    }
    await onChanged();
  }

  return (
    <>
      <APageSection
        title="Adresses"
        action={
          <AButton
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              setError(null);
              setOpen(true);
            }}
          >
            + Adresse
          </AButton>
        }
      >
        {addresses.length === 0 ? (
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Aucune adresse.
          </p>
        ) : (
          <ul className="space-y-2 text-[length:var(--a-text-sm)]">
            {addresses.map((a) => (
              <li
                key={a.id}
                className="a-underlay flex flex-wrap items-start justify-between gap-2 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ABadge tone="neutral">
                      {ADDRESS_TYPE_LABELS[a.type as CustomerAddressType] ??
                        a.type}
                    </ABadge>
                    {a.isPrimary ? (
                      <ABadge tone="info">Principale</ABadge>
                    ) : null}
                    {a.label ? (
                      <span className="text-a-fg-muted">{a.label}</span>
                    ) : null}
                  </div>
                  <p className="mt-1">
                    {a.line1}
                    {a.line2 ? `, ${a.line2}` : ""}
                  </p>
                  <p className="text-a-fg-muted">
                    {[a.postalCode, a.city, a.governorate]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                  {a.contactName || a.contactPhone ? (
                    <p className="text-a-fg-muted">
                      {[a.contactName, a.contactPhone]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                </div>
                <AButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void onRemove(a.id)}
                >
                  Archiver
                </AButton>
              </li>
            ))}
          </ul>
        )}
      </APageSection>

      <ADrawer
        open={open}
        onOpenChange={setOpen}
        title="Nouvelle adresse"
        footer={
          <div className="flex justify-end gap-2">
            <AButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setOpen(false)}
            >
              Annuler
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void onAdd()}
            >
              {busy ? "…" : "Ajouter"}
            </AButton>
          </div>
        }
      >
        <div className="space-y-3 p-4">
          <Field label="Type">
            <select
              className={softSelect}
              value={form.type}
              onChange={(e) =>
                setForm({
                  ...form,
                  type: e.target.value as CustomerAddressType,
                })
              }
            >
              {ADDRESS_TYPES.map((t) => (
                <option key={t} value={t}>
                  {ADDRESS_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Libellé">
            <AInput
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
            />
          </Field>
          <Field label="Ligne 1">
            <AInput
              value={form.line1}
              onChange={(e) => setForm({ ...form, line1: e.target.value })}
            />
          </Field>
          <Field label="Ligne 2">
            <AInput
              value={form.line2}
              onChange={(e) => setForm({ ...form, line2: e.target.value })}
            />
          </Field>
          <Field label="Ville">
            <AInput
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </Field>
          <Field label="Gouvernorat">
            <AInput
              value={form.governorate}
              onChange={(e) =>
                setForm({ ...form, governorate: e.target.value })
              }
            />
          </Field>
          <Field label="Code postal">
            <AInput
              value={form.postalCode}
              onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
            />
          </Field>
          <Field label="Contact site">
            <AInput
              value={form.contactName}
              onChange={(e) =>
                setForm({ ...form, contactName: e.target.value })
              }
            />
          </Field>
          <Field label="Tél. site">
            <AInput
              value={form.contactPhone}
              onChange={(e) =>
                setForm({ ...form, contactPhone: e.target.value })
              }
            />
          </Field>
          <Field label="Instructions">
            <AInput
              value={form.instructions}
              onChange={(e) =>
                setForm({ ...form, instructions: e.target.value })
              }
            />
          </Field>
          <ToggleRow
            label="Adresse principale"
            checked={form.isPrimary}
            onChange={(v) => setForm({ ...form, isPrimary: v })}
          />
          {error ? (
            <p className="text-[length:var(--a-text-sm)] text-a-danger">
              {error}
            </p>
          ) : null}
        </div>
      </ADrawer>
      {confirmElement}
    </>
  );
}

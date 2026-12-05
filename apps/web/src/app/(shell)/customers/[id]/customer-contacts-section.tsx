"use client";

import { useState } from "react";
import {
  ABadge,
  AButton,
  ADrawer,
  AInput,
  APageSection,
  ASwitch,
} from "@/components/a";
import { addCustomerContact, type Customer } from "@/lib/customers";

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
  name: "",
  phone: "",
  whatsapp: "",
  email: "",
  role: "",
  isPrimary: false,
  canOrder: false,
  receiveInvoices: false,
  portalAccess: false,
};

export function CustomerContactsSection({
  customer,
  busy,
  setBusy,
  onChanged,
}: {
  customer: Customer;
  busy: boolean;
  setBusy: (v: boolean) => void;
  onChanged: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);

  const contacts = customer.contacts ?? [];

  async function onAdd() {
    if (!form.name.trim()) {
      setError("Nom requis.");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await addCustomerContact(customer.id, {
      name: form.name.trim(),
      phone: form.phone.trim() || undefined,
      whatsapp: form.whatsapp.trim() || undefined,
      email: form.email.trim() || undefined,
      role: form.role.trim() || undefined,
      isPrimary: form.isPrimary,
      canOrder: form.canOrder,
      receiveInvoices: form.receiveInvoices,
      portalAccess: form.portalAccess,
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

  return (
    <>
      <APageSection
        title="Contacts"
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
            + Contact
          </AButton>
        }
      >
        {contacts.length === 0 ? (
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Aucun contact.
          </p>
        ) : (
          <ul className="space-y-2 text-[length:var(--a-text-sm)]">
            {contacts.map((c) => (
              <li key={c.id} className="a-underlay px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{c.name}</span>
                  {c.isPrimary ? <ABadge tone="info">Principal</ABadge> : null}
                  {c.canOrder ? (
                    <ABadge tone="neutral">Peut commander</ABadge>
                  ) : null}
                  {c.portalAccess ? (
                    <ABadge tone="neutral">Portail</ABadge>
                  ) : null}
                </div>
                <p className="mt-1 text-a-fg-muted">
                  {[c.role, c.phone, c.whatsapp ? `WA ${c.whatsapp}` : null, c.email]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </APageSection>

      <ADrawer
        open={open}
        onOpenChange={setOpen}
        title="Nouveau contact"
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
          <Field label="Nom">
            <AInput
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </Field>
          <Field label="Rôle">
            <AInput
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            />
          </Field>
          <Field label="Téléphone">
            <AInput
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </Field>
          <Field label="WhatsApp">
            <AInput
              value={form.whatsapp}
              onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
            />
          </Field>
          <Field label="Email">
            <AInput
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
          <ToggleRow
            label="Contact principal"
            checked={form.isPrimary}
            onChange={(v) => setForm({ ...form, isPrimary: v })}
          />
          <ToggleRow
            label="Peut commander"
            checked={form.canOrder}
            onChange={(v) => setForm({ ...form, canOrder: v })}
          />
          <ToggleRow
            label="Reçoit factures"
            checked={form.receiveInvoices}
            onChange={(v) => setForm({ ...form, receiveInvoices: v })}
          />
          <ToggleRow
            label="Accès portail (flag)"
            checked={form.portalAccess}
            onChange={(v) => setForm({ ...form, portalAccess: v })}
          />
          {error ? (
            <p className="text-[length:var(--a-text-sm)] text-a-danger">
              {error}
            </p>
          ) : null}
        </div>
      </ADrawer>
    </>
  );
}

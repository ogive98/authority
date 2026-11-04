"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ABadge,
  AButton,
  ADialog,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AInput,
  AOverflowMenu,
  APageBody,
  APageSection,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import {
  createTaxSupplement,
  deleteTaxSupplement,
  fetchTaxSupplements,
  patchTaxSupplement,
  type TaxSupplement,
} from "@/lib/tax";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: TaxSupplement[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type FormMode = "create" | "edit";

type FormState = {
  code: string;
  label: string;
  description: string;
  calcMethod: "RATE" | "FIXED" | "QTY";
  value: string;
  unit: string;
  validFrom: string;
  validTo: string;
  active: boolean;
};

const INITIAL_FORM: FormState = {
  code: "",
  label: "",
  description: "",
  calcMethod: "FIXED",
  value: "",
  unit: "",
  validFrom: new Date().toISOString().slice(0, 10),
  validTo: "",
  active: true,
};

function calcMethodLabel(method: string): string {
  if (method === "RATE") return "Pourcentage";
  if (method === "QTY") return "Par quantité";
  return "Fixe";
}

function formatValue(supplement: TaxSupplement): string {
  if (supplement.calcMethod === "RATE") {
    return `${(supplement.value / 100).toFixed(2)} %`;
  }
  if (supplement.calcMethod === "QTY") {
    return `${supplement.value} millimes / ${supplement.unit ?? "unité"}`;
  }
  return `${supplement.value} millimes`;
}

export default function TaxSupplementsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [modalMode, setModalMode] = useState<FormMode>("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const res = await fetchTaxSupplements();
    if (!res.ok) {
      if (res.status === 403) {
        setState({ kind: "forbidden", message: res.message });
        return;
      }
      setState({ kind: "error", message: res.message });
      return;
    }
    setState({ kind: "ok", items: res.data.items });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setModalMode("create");
    setEditingId(null);
    setForm(INITIAL_FORM);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (item: TaxSupplement) => {
    setModalMode("edit");
    setEditingId(item.id);
    setForm({
      code: item.code,
      label: item.label,
      description: item.description ?? "",
      calcMethod: item.calcMethod,
      value: String(item.value),
      unit: item.unit ?? "",
      validFrom: item.validFrom.slice(0, 10),
      validTo: item.validTo?.slice(0, 10) ?? "",
      active: item.active,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!form.code.trim() || !form.label.trim() || !form.value.trim()) {
      setFormError("Code, libellé et valeur sont requis.");
      return;
    }

    const value = Number(form.value);
    if (Number.isNaN(value) || value < 0) {
      setFormError("Valeur invalide.");
      return;
    }

    setBusy(true);
    setFormError(null);

    const payload = {
      code: form.code.trim(),
      label: form.label.trim(),
      description: form.description.trim() || undefined,
      calcMethod: form.calcMethod,
      value,
      unit: form.unit.trim() || undefined,
      validFrom: new Date(form.validFrom).toISOString(),
      validTo: form.validTo ? new Date(form.validTo).toISOString() : undefined,
    };

    const res =
      modalMode === "create"
        ? await createTaxSupplement(payload)
        : await patchTaxSupplement(editingId!, { ...payload, active: form.active });

    setBusy(false);

    if (!res.ok) {
      setFormError(res.message);
      return;
    }

    setDialogOpen(false);
    load();
  };

  const handleToggleActive = async (item: TaxSupplement) => {
    const res = await patchTaxSupplement(item.id, { active: !item.active });
    if (res.ok) load();
  };

  const handleDelete = async (item: TaxSupplement) => {
    if (!confirm(`Supprimer le supplément "${item.label}" ?`)) return;
    const res = await deleteTaxSupplement(item.id);
    if (res.ok) load();
  };

  if (state.kind === "loading") {
    return (
      <>
        <AScreenHeader title="Suppléments produit" description="Fiscalité" />
        <APageBody>
          <ASkeleton lines={6} />
        </APageBody>
      </>
    );
  }

  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }

  if (state.kind === "error") {
    return <AErrorState message={state.message} onRetry={load} />;
  }

  const items = state.items;

  return (
    <>
      <AScreenHeader
        title="Suppléments produit"
        description="Taxes supplémentaires par produit et client"
        primary={
          <AButton onClick={openCreate}>Nouveau supplément</AButton>
        }
      />
      <APageBody>
        <APageSection>
          {items.length === 0 ? (
            <AEmptyState
              title="Aucun supplément"
              description="Créez un supplément produit pour commencer."
              actionLabel="Nouveau supplément"
              onAction={openCreate}
            />
          ) : (
            <ASoftTable>
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>Code</ASoftTh>
                  <ASoftTh>Libellé</ASoftTh>
                  <ASoftTh>Type</ASoftTh>
                  <ASoftTh>Valeur</ASoftTh>
                  <ASoftTh>Validité</ASoftTh>
                  <ASoftTh>Statut</ASoftTh>
                  <ASoftTh />
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {items.map((item) => (
                  <ASoftTr key={item.id}>
                    <ASoftTd>{item.code}</ASoftTd>
                    <ASoftTd>{item.label}</ASoftTd>
                    <ASoftTd>{calcMethodLabel(item.calcMethod)}</ASoftTd>
                    <ASoftTd>{formatValue(item)}</ASoftTd>
                    <ASoftTd>
                      {new Date(item.validFrom).toLocaleDateString("fr-FR")}
                      {item.validTo &&
                        ` → ${new Date(item.validTo).toLocaleDateString("fr-FR")}`}
                    </ASoftTd>
                    <ASoftTd>
                      <ABadge tone={item.active ? "success" : "neutral"}>
                        {item.active ? "Actif" : "Inactif"}
                      </ABadge>
                    </ASoftTd>
                    <ASoftTd align="right">
                      <AOverflowMenu
                        items={[
                          {
                            id: "edit",
                            label: "Modifier",
                            onSelect: () => openEdit(item),
                          },
                          {
                            id: "toggle",
                            label: item.active ? "Désactiver" : "Activer",
                            onSelect: () => handleToggleActive(item),
                          },
                          {
                            id: "delete",
                            label: "Supprimer",
                            onSelect: () => handleDelete(item),
                            danger: true,
                          },
                        ]}
                      />
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )}
        </APageSection>
      </APageBody>

      <ADialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={modalMode === "create" ? "Nouveau supplément" : "Modifier supplément"}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <AButton onClick={() => setDialogOpen(false)} disabled={busy} variant="ghost">
              Annuler
            </AButton>
            <AButton onClick={handleSubmit} disabled={busy}>
              {busy ? "Enregistrement..." : "Enregistrer"}
            </AButton>
          </div>
        }
      >
        <div className="grid gap-4">
          <div className="grid gap-2">
            <label className="text-sm font-medium">Code</label>
            <AInput
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              disabled={modalMode === "edit"}
              placeholder="ex: TAXE-BUR"
              aria-label="Code"
            />
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-medium">Libellé</label>
            <AInput
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              placeholder="ex: Taxe locale burrata"
              aria-label="Libellé"
            />
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-medium">Description</label>
            <AInput
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Description optionnelle"
              aria-label="Description"
            />
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-medium">Type de calcul</label>
            <select
              className="w-full rounded-md border border-a-stroke bg-a-surface-2 px-3 py-2 text-sm"
              value={form.calcMethod}
              onChange={(e) =>
                setForm({ ...form, calcMethod: e.target.value as any })
              }
            >
              <option value="FIXED">Montant fixe (millimes)</option>
              <option value="RATE">Pourcentage (centièmes)</option>
              <option value="QTY">Par quantité (millimes/unité)</option>
            </select>
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-medium">Valeur</label>
            <AInput
              type="number"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
              placeholder={
                form.calcMethod === "RATE"
                  ? "ex: 1900 pour 19%"
                  : "ex: 500 pour 500 millimes"
              }
              aria-label="Valeur"
            />
          </div>
          {form.calcMethod === "QTY" && (
            <div className="grid gap-2">
              <label className="text-sm font-medium">Unité</label>
              <AInput
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="ex: kg, pièce, litre"
                aria-label="Unité"
              />
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <label className="text-sm font-medium">Valide depuis</label>
              <AInput
                type="date"
                value={form.validFrom}
                onChange={(e) => setForm({ ...form, validFrom: e.target.value })}
                aria-label="Valide depuis"
              />
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium">Valide jusqu'à</label>
              <AInput
                type="date"
                value={form.validTo}
                onChange={(e) => setForm({ ...form, validTo: e.target.value })}
                aria-label="Valide jusqu'à"
              />
            </div>
          </div>
          {modalMode === "edit" && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
              />
              <span>Actif</span>
            </label>
          )}
          {formError && (
            <div className="text-sm text-red-600">{formError}</div>
          )}
        </div>
      </ADialog>
    </>
  );
}

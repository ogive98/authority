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
  useAConfirm,
} from "@/components/a";
import {
  createTaxSupplement,
  deleteTaxSupplement,
  fetchTaxSupplements,
  patchTaxSupplement,
  type TaxSupplement,
} from "@/lib/tax";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDate, formatIntlDecimal } from "@/lib/i18n/format";
import { fetchCustomers } from "@/lib/customers";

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
  productIds: string[];
  customerIds: string[];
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
  productIds: [],
  customerIds: [],
};

type CatalogProduct = {
  id: string;
  sku: string;
  name: string;
  status?: string;
};
type CatalogCustomer = { id: string; code: string; legalName: string };

function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

function calcMethodLabel(method: string): string {
  if (method === "RATE") return "Pourcentage";
  if (method === "QTY") return "Par quantité";
  return "Fixe";
}

function formatValue(supplement: TaxSupplement, locale: string): string {
  if (supplement.calcMethod === "RATE") {
    return `${formatIntlDecimal(supplement.value / 100, locale, 2)} %`;
  }
  if (supplement.calcMethod === "QTY") {
    return `${supplement.value} millimes / ${supplement.unit ?? "unité"}`;
  }
  return `${supplement.value} millimes`;
}

export default function TaxSupplementsPage() {
  const locale = useIntlLocale();
  const [confirm, confirmElement] = useAConfirm();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [modalMode, setModalMode] = useState<FormMode>("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [customers, setCustomers] = useState<CatalogCustomer[]>([]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/v1/products", {
          credentials: "include",
        });
        if (res.ok) {
          const data = (await res.json()) as { items: CatalogProduct[] };
          setProducts(
            data.items
              .filter(
                (p) =>
                  !p.status || p.status === "ACTIVE" || p.status === "DRAFT",
              )
              .map((p) => ({ id: p.id, sku: p.sku, name: p.name })),
          );
        }
      } catch {
        /* catalogue indisponible — saisie des identifiants impossible */
      }
      const res = await fetchCustomers();
      if (res.ok) {
        setCustomers(
          res.data.items.map((c) => ({
            id: c.id,
            code: c.code,
            legalName: c.legalName,
          })),
        );
      }
    })();
  }, []);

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
      productIds: item.productIds,
      customerIds: item.customerIds,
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
      label: form.label.trim(),
      description: form.description.trim() || undefined,
      calcMethod: form.calcMethod,
      value,
      unit: form.unit.trim() || undefined,
      validFrom: new Date(form.validFrom).toISOString(),
      validTo: form.validTo ? new Date(form.validTo).toISOString() : undefined,
      productIds: form.productIds,
      customerIds: form.customerIds,
    };

    const res =
      modalMode === "create"
        ? await createTaxSupplement({ code: form.code.trim(), ...payload })
        : await patchTaxSupplement(editingId!, {
            ...payload,
            validTo: form.validTo ? new Date(form.validTo).toISOString() : null,
            active: form.active,
          });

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
    const ok = await confirm({
      risk: "destroy",
      title: `Supprimer le supplément « ${item.label} » ?`,
      consequence: "Le supplément ne sera plus appliqué aux nouveaux documents.",
      confirmLabel: "Supprimer",
    });
    if (!ok) return;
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
    return (
      <div data-constitution="" className="flex min-h-full flex-col">
        <AForbiddenState message={state.message} />
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div data-constitution="" className="flex min-h-full flex-col">
        <AErrorState message={state.message} onRetry={load} />
      </div>
    );
  }

  const items = state.items;

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        title="Suppléments produit"
        description="Taxes supplémentaires par produit et client"
        primary={<AButton onClick={openCreate}>Nouveau supplément</AButton>}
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
                  <ASoftTh>Périmètre</ASoftTh>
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
                    <ASoftTd>{formatValue(item, locale)}</ASoftTd>
                    <ASoftTd>
                      {item.productIds.length === 0
                        ? "Tous produits"
                        : `${item.productIds.length} produit${item.productIds.length > 1 ? "s" : ""}`}
                      {" · "}
                      {item.customerIds.length === 0
                        ? "tous clients"
                        : `${item.customerIds.length} client${item.customerIds.length > 1 ? "s" : ""}`}
                    </ASoftTd>
                    <ASoftTd>
                      {formatIntlDate(item.validFrom, locale)}
                      {item.validTo &&
                        ` → ${formatIntlDate(item.validTo, locale)}`}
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
        title={
          modalMode === "create" ? "Nouveau supplément" : "Modifier supplément"
        }
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <AButton
              onClick={() => setDialogOpen(false)}
              disabled={busy}
              variant="ghost"
            >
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
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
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
                setForm({
                  ...form,
                  calcMethod: e.target.value as FormState["calcMethod"],
                })
              }
            >
              <option value="FIXED">
                Montant fixe (millimes, par facture)
              </option>
              <option value="RATE">Pourcentage (centièmes)</option>
              <option value="QTY">
                Par quantité (millimes par kg / pièce)
              </option>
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
          <CheckList
            title="Produits concernés"
            items={products.map((p) => ({
              id: p.id,
              label: `${p.sku} · ${p.name}`,
            }))}
            selected={form.productIds}
            onToggle={(id) =>
              setForm({ ...form, productIds: toggleId(form.productIds, id) })
            }
            searchPlaceholder="Rechercher un produit…"
            hint="Aucun produit coché = s'applique à tous les produits."
          />
          <CheckList
            title="Clients concernés"
            items={customers.map((c) => ({
              id: c.id,
              label: `${c.code} · ${c.legalName}`,
            }))}
            selected={form.customerIds}
            onToggle={(id) =>
              setForm({ ...form, customerIds: toggleId(form.customerIds, id) })
            }
            searchPlaceholder="Rechercher un client…"
            hint="Aucun client coché = s'applique à tous les clients. Ce même rattachement se règle depuis la fiche client."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <label className="text-sm font-medium">Valide depuis</label>
              <AInput
                type="date"
                value={form.validFrom}
                onChange={(e) =>
                  setForm({ ...form, validFrom: e.target.value })
                }
                aria-label="Valide depuis"
              />
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium">Valide jusqu&apos;à</label>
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
            <div className="text-sm text-a-danger">{formError}</div>
          )}
        </div>
      </ADialog>
      {confirmElement}
    </div>
  );
}

function CheckList({
  title,
  items,
  selected,
  onToggle,
  searchPlaceholder,
  hint,
}: {
  title: string;
  items: Array<{ id: string; label: string }>;
  selected: string[];
  onToggle: (id: string) => void;
  searchPlaceholder: string;
  hint: string;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? items.filter((item) => item.label.toLowerCase().includes(needle))
    : items;

  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-sm font-medium">{title}</label>
        <span className="text-[11px] text-a-fg-muted">
          {selected.length} sélectionné{selected.length > 1 ? "s" : ""}
        </span>
      </div>
      <AInput
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={searchPlaceholder}
        aria-label={`Recherche ${title}`}
      />
      <div className="max-h-40 overflow-y-auto rounded-md border border-a-stroke bg-a-surface-2 p-2">
        {filtered.length === 0 ? (
          <p className="text-xs text-a-fg-muted">Aucun résultat.</p>
        ) : (
          filtered.map((item) => (
            <label
              key={item.id}
              className="flex cursor-pointer items-center gap-2 py-0.5 text-sm"
            >
              <input
                type="checkbox"
                checked={selected.includes(item.id)}
                onChange={() => onToggle(item.id)}
              />
              <span className="truncate">{item.label}</span>
            </label>
          ))
        )}
      </div>
      <p className="text-[11px] text-a-fg-muted">{hint}</p>
    </div>
  );
}

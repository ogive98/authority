"use client";
import { ModuleInsights } from "@/components/analytics/module-insights";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Archive, ArrowRight, FileText, MoreHorizontal, Pencil } from "lucide-react";
import {
  DocumentContextMenu,
  useDocumentContextMenu,
  type DocumentMenuAction,
} from "@/components/document-context-menu";
import {
  ABadge,
  AButton,
  ADrawer,
  AEmptyState,
  AErrorState,
  AField,
  AFilterBar,
  AForbiddenState,
  AFormSection,
  AInput,
  AListUtilities,
  APageBody,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftThead,
  ASoftTr,
  ASwitch,
  erpListDescription,
} from "@/components/a";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";
import { FulfillmentDocToggle } from "@/components/fulfillment-doc-toggle";
import {
  STATUS_LABELS,
  addCustomerContact,
  archiveCustomer,
  blockCustomer,
  createCustomer,
  deleteCustomerPrice,
  fetchCustomer,
  fetchCustomerZones,
  fetchCustomers,
  setCustomerCredit,
  unblockCustomer,
  updateCustomer,
  upsertCustomerPrice,
  type Customer,
  type CustomerPrice,
  type CustomerZone,
  type FulfillmentDoc,
} from "@/lib/customers";
import {
  fetchCustomerFinancialOverview,
  type CustomerFinancialOverview,
} from "@/lib/finance";
import { softSelect } from "@/lib/d294-ui";
import { fetchSalesDrivers, type SalesDriver } from "@/lib/sales";
import {
  fetchCustomerSupplements,
  fetchTaxSupplements,
  setCustomerSupplements,
  type TaxSupplement,
} from "@/lib/tax";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: Customer[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type FormState = {
  code: string;
  legalName: string;
  nickname: string;
  taxId: string;
  salesRep: string;
  paymentTerms: string;
  bankName: string;
  rib: string;
  iban: string;
  creditLimit: string;
  zoneId: string;
  /** D333 — livreur habituel (employé) proposé aux commandes. */
  habitualDriverId: string;
  salubritaEmail: boolean;
  salubritaWhatsapp: boolean;
  salubritaPortal: boolean;
  fulfillmentDoc: FulfillmentDoc;
  contactName: string;
  contactPhone: string;
  contactWhatsapp: string;
  contactEmail: string;
};

export default function CustomersPage() {
  const locale = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [q, setQ] = useState("");
  const [zones, setZones] = useState<CustomerZone[]>([]);
  const [drivers, setDrivers] = useState<SalesDriver[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const menu = useDocumentContextMenu();
  const [priceProductId, setPriceProductId] = useState("");
  const [priceHt, setPriceHt] = useState("");
  const [priceBusy, setPriceBusy] = useState(false);
  const [priceProducts, setPriceProducts] = useState<
    Array<{ id: string; sku: string; name: string }>
  >([]);
  const [financeHub, setFinanceHub] = useState<
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "ok"; data: CustomerFinancialOverview }
    | { kind: "forbidden" }
    | { kind: "error"; message: string }
  >({ kind: "idle" });
  const [supplementCatalog, setSupplementCatalog] = useState<TaxSupplement[]>(
    [],
  );
  const [selectedSupplementIds, setSelectedSupplementIds] = useState<
    string[]
  >([]);
  const [initialSupplementIds, setInitialSupplementIds] = useState<string[]>(
    [],
  );

  useEffect(() => {
    void (async () => {
      const res = await fetchTaxSupplements({ activeOnly: true });
      if (res.ok) setSupplementCatalog(res.data.items);
    })();
  }, []);

  function toggleSupplement(id: string) {
    setSelectedSupplementIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  const emptyForm = useCallback(
    (): FormState => ({
      code: "",
      legalName: "",
      nickname: "",
      taxId: "",
      salesRep: "",
      paymentTerms: "",
      bankName: "",
      rib: "",
      iban: "",
      creditLimit: "",
      zoneId: "",
      habitualDriverId: "",
      salubritaEmail: false,
      salubritaWhatsapp: false,
      salubritaPortal: true,
      fulfillmentDoc: "DELIVERY_NOTE",
      contactName: "",
      contactPhone: "",
      contactWhatsapp: "",
      contactEmail: "",
    }),
    [],
  );

  const loadZones = useCallback(async () => {
    const res = await fetchCustomerZones();
    if (res.ok) setZones(res.data);
  }, []);

  const loadPriceProducts = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/products", { credentials: "include" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        items: Array<{ id: string; sku: string; name: string; status?: string }>;
      };
      setPriceProducts(
        data.items
          .filter((p) => !p.status || p.status === "ACTIVE" || p.status === "DRAFT")
          .map((p) => ({ id: p.id, sku: p.sku, name: p.name })),
      );
    } catch {
      /* ignore */
    }
  }, []);

  const load = useCallback(async (query?: string) => {
    setState({ kind: "loading" });
    const res = await fetchCustomers(query);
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
    void load();
    void loadZones();
    void fetchSalesDrivers().then((res) => {
      if (res.ok) setDrivers(res.items);
    });
  }, [load, loadZones]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setFormError(null);
    setFinanceHub({ kind: "idle" });
    setSelectedSupplementIds([]);
    setInitialSupplementIds([]);
    setDrawerOpen(true);
  }

  async function openEdit(row: Customer) {
    setFormError(null);
    setPriceProductId("");
    setPriceHt("");
    setFinanceHub({ kind: "loading" });
    void loadPriceProducts();
    const [detail, linked] = await Promise.all([
      fetchCustomer(row.id),
      fetchCustomerSupplements(row.id),
    ]);
    if (linked.ok) {
      setSelectedSupplementIds(linked.data.supplementIds);
      setInitialSupplementIds(linked.data.supplementIds);
    } else {
      setSelectedSupplementIds([]);
      setInitialSupplementIds([]);
    }
    if (!detail.ok) {
      setState({ kind: "error", message: detail.message });
      return;
    }
    setEditing(detail.data);
    setForm({
      code: detail.data.code,
      legalName: detail.data.legalName,
      nickname: detail.data.nickname ?? "",
      taxId: detail.data.taxId ?? "",
      salesRep: detail.data.salesRep ?? "",
      paymentTerms: detail.data.paymentTerms ?? "",
      bankName: detail.data.bankName ?? "",
      rib: detail.data.rib ?? "",
      iban: detail.data.iban ?? "",
      creditLimit: detail.data.creditLimit ?? "",
      zoneId: detail.data.zoneId ?? "",
      habitualDriverId: detail.data.habitualDriverId ?? "",
      salubritaEmail: detail.data.salubritaEmail ?? false,
      salubritaWhatsapp: detail.data.salubritaWhatsapp ?? false,
      salubritaPortal: detail.data.salubritaPortal ?? true,
      fulfillmentDoc: detail.data.fulfillmentDoc ?? "DELIVERY_NOTE",
      contactName: "",
      contactPhone: "",
      contactWhatsapp: "",
      contactEmail: "",
    });
    setDrawerOpen(true);
    const hub = await fetchCustomerFinancialOverview(row.id);
    if (hub.ok) setFinanceHub({ kind: "ok", data: hub.data });
    else if (hub.status === 403) setFinanceHub({ kind: "forbidden" });
    else setFinanceHub({ kind: "error", message: hub.message });
  }

  async function onSave() {
    if (!form) return;
    setBusy(true);
    setFormError(null);
    try {
      const zoneId = form.zoneId.trim() || null;
      const habitualDriverId = form.habitualDriverId.trim() || null;
      const creditLimit = form.creditLimit.trim() || undefined;

      if (!editing) {
        const contacts =
          form.contactName.trim().length > 0
            ? [
                {
                  name: form.contactName.trim(),
                  phone: form.contactPhone.trim() || undefined,
                  whatsapp: form.contactWhatsapp.trim() || undefined,
                  email: form.contactEmail.trim() || undefined,
                },
              ]
            : undefined;
        const res = await createCustomer({
          code: form.code.trim(),
          legalName: form.legalName.trim(),
          nickname: form.nickname.trim() || undefined,
          taxId: form.taxId.trim() || undefined,
          salesRep: form.salesRep.trim() || undefined,
          paymentTerms: form.paymentTerms.trim() || undefined,
          bankName: form.bankName.trim() || undefined,
          rib: form.rib.trim() || undefined,
          iban: form.iban.trim() || undefined,
          creditLimit,
          zoneId,
          habitualDriverId,
          salubritaEmail: form.salubritaEmail,
          salubritaWhatsapp: form.salubritaWhatsapp,
          salubritaPortal: form.salubritaPortal,
          fulfillmentDoc: form.fulfillmentDoc,
          contacts,
        });
        if (!res.ok) {
          setFormError(res.message);
          return;
        }
        if (selectedSupplementIds.length > 0) {
          const supp = await setCustomerSupplements(
            res.data.id,
            selectedSupplementIds,
          );
          if (!supp.ok) {
            setFormError(
              `Client créé, mais suppléments non enregistrés : ${supp.message}`,
            );
            return;
          }
        }
      } else {
        let version = editing.version;
        const res = await updateCustomer(editing.id, {
          legalName: form.legalName.trim(),
          nickname: form.nickname.trim() || undefined,
          taxId: form.taxId.trim() || undefined,
          salesRep: form.salesRep.trim() || undefined,
          paymentTerms: form.paymentTerms.trim() || undefined,
          bankName: form.bankName.trim() || undefined,
          rib: form.rib.trim() || undefined,
          iban: form.iban.trim() || undefined,
          zoneId,
          habitualDriverId,
          salubritaEmail: form.salubritaEmail,
          salubritaWhatsapp: form.salubritaWhatsapp,
          salubritaPortal: form.salubritaPortal,
          fulfillmentDoc: form.fulfillmentDoc,
          version,
        });
        if (!res.ok) {
          setFormError(res.message);
          return;
        }
        version = res.data.version;

        const nextCredit = form.creditLimit.trim();
        const prevCredit = editing.creditLimit ?? "";
        if (nextCredit !== prevCredit && nextCredit.length > 0) {
          const creditRes = await setCustomerCredit(editing.id, {
            creditLimit: nextCredit,
            version,
          });
          if (!creditRes.ok) {
            setFormError(creditRes.message);
            return;
          }
          version = creditRes.data.version;
          setEditing(creditRes.data);
        } else {
          setEditing(res.data);
        }

        if (form.contactName.trim()) {
          const contactRes = await addCustomerContact(editing.id, {
            name: form.contactName.trim(),
            phone: form.contactPhone.trim() || undefined,
            whatsapp: form.contactWhatsapp.trim() || undefined,
            email: form.contactEmail.trim() || undefined,
          });
          if (!contactRes.ok) {
            setFormError(contactRes.message);
            return;
          }
        }

        const supplementsChanged =
          selectedSupplementIds.length !== initialSupplementIds.length ||
          selectedSupplementIds.some(
            (id) => !initialSupplementIds.includes(id),
          );
        if (supplementsChanged) {
          const supp = await setCustomerSupplements(
            editing.id,
            selectedSupplementIds,
          );
          if (!supp.ok) {
            setFormError(`Suppléments non enregistrés : ${supp.message}`);
            return;
          }
          setInitialSupplementIds(selectedSupplementIds);
        }
      }
      setDrawerOpen(false);
      await load(q);
    } finally {
      setBusy(false);
    }
  }

  async function onArchive(row: Customer) {
    const res = await archiveCustomer(row.id);
    if (!res.ok) {
      setState({ kind: "error", message: res.message });
      return;
    }
    await load(q);
  }

  function customerMenuActions(row: Customer): DocumentMenuAction[] {
    return [
      {
        id: "fiche",
        label: "Ouvrir la fiche",
        hint: row.code,
        icon: <FileText />,
        href: `/customers/${row.id}`,
      },
      {
        id: "edit",
        label: "Éditer",
        icon: <Pencil />,
        onSelect: () => void openEdit(row),
      },
      {
        id: "archive",
        label: "Archiver",
        icon: <Archive />,
        danger: true,
        separatorBefore: true,
        onSelect: () => void onArchive(row),
      },
    ];
  }

  async function onToggleBlock() {
    if (!editing || !form) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = editing.blocked
        ? await unblockCustomer(editing.id, { version: editing.version })
        : await blockCustomer(editing.id, {
            reason: "Bloqué depuis fiche client",
            version: editing.version,
          });
      if (!res.ok) {
        setFormError(res.message);
        return;
      }
      setEditing(res.data);
      await load(q);
    } finally {
      setBusy(false);
    }
  }

  async function onSavePrice() {
    if (!editing) return;
    const ht = Number(priceHt.replace(",", "."));
    if (!priceProductId || !Number.isFinite(ht) || ht < 0) {
      setFormError("Tarif : produit et prix HT ≥ 0 requis.");
      return;
    }
    setPriceBusy(true);
    setFormError(null);
    const res = await upsertCustomerPrice(editing.id, {
      productId: priceProductId,
      unitPriceHt: ht,
    });
    setPriceBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    const detail = await fetchCustomer(editing.id);
    if (detail.ok) setEditing(detail.data);
    setPriceProductId("");
    setPriceHt("");
  }

  async function onDeletePrice(productId: string) {
    if (!editing) return;
    setPriceBusy(true);
    setFormError(null);
    const res = await deleteCustomerPrice(editing.id, productId);
    setPriceBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    const detail = await fetchCustomer(editing.id);
    if (detail.ok) setEditing(detail.data);
  }

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        title="Clients"
        description={erpListDescription(
          state.kind === "ok" ? state.items.length : null,
          "fiches party · contacts · zones · crédit",
        )}
        primary={
          <AButton type="button" size="sm" onClick={openCreate}>
            {LAYOUT_ACTIONS.newCustomer}
          </AButton>
        }
      />
      <APageBody>
        <ModuleInsights module="customers" className="mb-4" />
        <AFilterBar
          search={
            <AInput
              id="cus-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher code, surnom, raison sociale…"
              aria-label="Recherche"
              onKeyDown={(e) => {
                if (e.key === "Enter") void load(q);
              }}
            />
          }
          utilities={<AListUtilities onFilter={() => void load(q)} />}
        />

        {state.kind === "loading" ? (
          <div className="space-y-2">
            <ASkeleton className="h-10 w-full" />
            <ASkeleton className="h-10 w-full" />
          </div>
        ) : null}

        {state.kind === "forbidden" ? (
          <AForbiddenState message={state.message} />
        ) : null}

        {state.kind === "error" ? (
          <AErrorState
            message={state.message}
            retryable
            onRetry={() => void load(q)}
          />
        ) : null}

        {state.kind === "ok" && state.items.length === 0 ? (
          <AEmptyState
            title="Aucun client"
            description="Créez la première fiche client."
            actionLabel={LAYOUT_ACTIONS.newCustomer}
            onAction={openCreate}
          />
        ) : null}

        {state.kind === "ok" && state.items.length > 0 ? (
          <ASoftTable className="min-w-[44rem]">
            <ASoftThead>
              <tr>
                <th className="a-table-cell font-medium">Code</th>
                <th className="a-table-cell font-medium">Surnom</th>
                <th className="a-table-cell font-medium">Raison sociale</th>
                <th className="a-table-cell font-medium">Zone</th>
                <th className="a-table-cell font-medium">Crédit</th>
                <th className="a-table-cell font-medium">Statut</th>
                <th className="a-table-cell font-medium">Actions</th>
              </tr>
            </ASoftThead>
            <tbody>
              {state.items.map((row) => (
                <ASoftTr
                  key={row.id}
                  tabIndex={-1}
                  onContextMenu={(event) =>
                    menu.openFromEvent(event, customerMenuActions(row), {
                      title: `Client ${row.code}`,
                      subtitle: row.nickname ?? row.legalName,
                    })
                  }
                  onKeyDown={(event) =>
                    menu.openFromKeyboard(event, customerMenuActions(row), {
                      title: `Client ${row.code}`,
                      subtitle: row.nickname ?? row.legalName,
                    })
                  }
                  onTouchStart={(event) =>
                    menu.longPressStart(event, customerMenuActions(row), {
                      title: `Client ${row.code}`,
                      subtitle: row.nickname ?? row.legalName,
                    })
                  }
                  onTouchMove={menu.longPressMove}
                  onTouchEnd={menu.longPressCancel}
                >
                    <td className="a-mono a-table-cell">
                      <Link
                        href={`/customers/${row.id}`}
                        className="text-a-accent hover:underline"
                      >
                        {row.code}
                      </Link>
                    </td>
                    <td className="a-table-cell text-a-fg-muted">
                      {row.nickname ?? "—"}
                    </td>
                    <td className="a-table-cell">{row.legalName}</td>
                    <td className="a-table-cell text-a-fg-muted">
                      {row.zoneCode ?? "—"}
                    </td>
                    <td className="a-mono a-table-cell">
                      {row.creditLimit ?? "—"}
                    </td>
                    <td className="a-table-cell">
                      {row.blocked ? (
                        <ABadge tone="danger">Bloqué</ABadge>
                      ) : (
                        <ABadge tone="success">
                          {STATUS_LABELS[row.status]}
                        </ABadge>
                      )}
                    </td>
                    <td className="a-table-cell">
                      <div className="flex flex-wrap gap-2">
                        <Link
                          href={`/customers/${row.id}`}
                          className="inline-flex items-center rounded-[var(--a-radius-sm)] px-2.5 py-1 text-[length:var(--a-text-sm)] text-a-accent underline-offset-4 hover:underline"
                        >
                          Fiche
                        </Link>
                        <AButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => void openEdit(row)}
                        >
                          Éditer
                        </AButton>
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void onArchive(row)}
                        >
                          Archiver
                        </AButton>
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          title="Plus d'actions (clic droit)"
                          aria-label={`Plus d'actions pour ${row.code}`}
                          aria-haspopup="menu"
                          onClick={(event) => {
                            const rect =
                              event.currentTarget.getBoundingClientRect();
                            menu.openAt(
                              rect.left,
                              rect.bottom + 4,
                              customerMenuActions(row),
                              {
                                title: `Client ${row.code}`,
                                subtitle: row.nickname ?? row.legalName,
                              },
                            );
                          }}
                        >
                          <MoreHorizontal className="size-4" aria-hidden />
                        </AButton>
                      </div>
                    </td>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
        ) : null}
      </APageBody>

      <ADrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={editing ? "Éditer client" : "Nouveau client"}
        description="Party master data + contacts, zone et crédit"
        footer={
          <div className="flex flex-wrap justify-between gap-2">
            {editing ? (
              <AButton
                type="button"
                variant={editing.blocked ? "secondary" : "ghost"}
                size="sm"
                disabled={busy}
                onClick={() => void onToggleBlock()}
              >
                {editing.blocked ? "Débloquer" : "Bloquer"}
              </AButton>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <AButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setDrawerOpen(false)}
              >
                Annuler
              </AButton>
              <AButton
                type="button"
                size="sm"
                disabled={busy || !form}
                onClick={() => void onSave()}
              >
                {busy ? "…" : "Enregistrer"}
              </AButton>
            </div>
          </div>
        }
      >
        {form ? (
          <div className="space-y-5 p-4">
            <AFormSection title="Identité">
              {!editing ? (
                <Field label="Code">
                  <AInput
                    value={form.code}
                    onChange={(e) =>
                      setForm({ ...form, code: e.target.value })
                    }
                  />
                </Field>
              ) : null}
              <Field label="Raison sociale">
                <AInput
                  value={form.legalName}
                  onChange={(e) =>
                    setForm({ ...form, legalName: e.target.value })
                  }
                />
              </Field>
              <Field label="Surnom (prise de commande)">
                <AInput
                  value={form.nickname}
                  onChange={(e) =>
                    setForm({ ...form, nickname: e.target.value })
                  }
                  placeholder="Ex. Atlas"
                />
              </Field>
              <Field label="Matricule fiscal">
                <AInput
                  value={form.taxId}
                  onChange={(e) => setForm({ ...form, taxId: e.target.value })}
                />
              </Field>
              <Field label="Commercial">
                <AInput
                  value={form.salesRep}
                  onChange={(e) =>
                    setForm({ ...form, salesRep: e.target.value })
                  }
                />
              </Field>
            </AFormSection>

            <AFormSection title="Coordonnées bancaires">
              <Field label="Banque">
                <AInput
                  placeholder="Nom de la banque"
                  value={form.bankName}
                  onChange={(e) =>
                    setForm({ ...form, bankName: e.target.value })
                  }
                />
              </Field>
              <Field label="RIB">
                <AInput
                  value={form.rib}
                  onChange={(e) => setForm({ ...form, rib: e.target.value })}
                />
              </Field>
              <Field label="IBAN">
                <AInput
                  value={form.iban}
                  onChange={(e) => setForm({ ...form, iban: e.target.value })}
                />
              </Field>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                Repris automatiquement sur le reçu et l’ordre de virement.
              </p>
            </AFormSection>

            <AFormSection title="Crédit / zone">
              <Field label="Conditions de paiement">
                <AInput
                  value={form.paymentTerms}
                  onChange={(e) =>
                    setForm({ ...form, paymentTerms: e.target.value })
                  }
                />
              </Field>
              <Field label="Plafond crédit (TND)">
                <AInput
                  className="a-mono"
                  value={form.creditLimit}
                  onChange={(e) =>
                    setForm({ ...form, creditLimit: e.target.value })
                  }
                  placeholder="Ex. 5000.000"
                  inputMode="decimal"
                />
              </Field>
              <Field label="Zone">
                <select
                  className={softSelect}
                  value={form.zoneId}
                  onChange={(e) =>
                    setForm({ ...form, zoneId: e.target.value })
                  }
                >
                  <option value="">— Aucune —</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.code} · {z.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Livreur habituel"
                hint="Proposé automatiquement à chaque nouvelle commande (modifiable à la saisie)."
              >
                <select
                  className={softSelect}
                  value={form.habitualDriverId}
                  onChange={(e) =>
                    setForm({ ...form, habitualDriverId: e.target.value })
                  }
                >
                  <option value="">— Aucun —</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.displayName}
                      {d.deliveryZoneName ? ` · ${d.deliveryZoneName}` : ""}
                    </option>
                  ))}
                </select>
              </Field>

              {editing ? (
                <div className="a-underlay space-y-3 rounded-md p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                      Hub financier
                    </p>
                    <Link
                      href="/finance"
                      className="inline-flex items-center gap-1 text-[length:var(--a-text-xs)] font-medium text-a-accent hover:underline"
                    >
                      Ouvrir Finance
                      <ArrowRight className="size-3.5" aria-hidden />
                    </Link>
                  </div>
                  {financeHub.kind === "loading" ? (
                    <ASkeleton className="h-16 w-full" />
                  ) : null}
                  {financeHub.kind === "forbidden" ? (
                    <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                      Finance non accessible (`finance.ar.read`).
                    </p>
                  ) : null}
                  {financeHub.kind === "error" ? (
                    <p className="text-[length:var(--a-text-xs)] text-a-danger">
                      {financeHub.message}
                    </p>
                  ) : null}
                  {financeHub.kind === "ok" ? (
                    <>
                      {financeHub.data.creditPressure?.level === "warn" ||
                      financeHub.data.creditPressure?.level === "breach" ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <ABadge
                            tone={
                              financeHub.data.creditPressure.level === "breach"
                                ? "danger"
                                : "warning"
                            }
                          >
                            {financeHub.data.creditPressure.level === "breach"
                              ? "Crédit dépassé"
                              : "Pression crédit"}
                          </ABadge>
                          <span className="a-mono text-[11px] text-a-fg-muted">
                            {financeHub.data.creditPressure.ratio != null
                              ? `${Math.round(financeHub.data.creditPressure.ratio * 100)}%`
                              : "—"}{" "}
                            du plafond · seuil{" "}
                            {Math.round(
                              financeHub.data.creditPressure.warnRatio * 100,
                            )}
                            %
                          </span>
                        </div>
                      ) : null}
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div>
                          <p className="text-[10px] text-a-fg-muted">Encours</p>
                          <p className="a-mono text-[length:var(--a-text-sm)] a-tabular">
                            {financeHub.data.credit.outstandingBalance}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-a-fg-muted">Échu</p>
                          <p className="a-mono text-[length:var(--a-text-sm)] a-tabular">
                            {financeHub.data.aging.overdueTotal}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-a-fg-muted">
                            Disponible
                          </p>
                          <p className="a-mono text-[length:var(--a-text-sm)] a-tabular">
                            {financeHub.data.availableCredit ?? "—"}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-a-fg-muted">Ouverts</p>
                          <p className="a-mono text-[length:var(--a-text-sm)] a-tabular">
                            {financeHub.data.openCount}
                            {financeHub.data.overdueCount > 0
                              ? ` · ${financeHub.data.overdueCount} éch.`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                        {financeHub.data.aging.buckets.map((b) => (
                          <div
                            key={b.key}
                            className="rounded-md bg-a-surface-3 px-2 py-1.5"
                          >
                            <p className="text-[10px] text-a-fg-muted">
                              {b.label}
                            </p>
                            <p className="a-mono text-[11px] a-tabular text-a-fg">
                              {b.amountOpen}
                            </p>
                            <p className="text-[10px] text-a-fg-subtle">
                              {b.count} créance{b.count === 1 ? "" : "s"}
                            </p>
                          </div>
                        ))}
                      </div>
                      <p className="text-[10px] text-a-fg-subtle">
                        Aging au {financeHub.data.aging.asOf} · TND as-recorded ·
                        source Finance (pas de doublon customers)
                      </p>
                    </>
                  ) : null}
                </div>
              ) : null}

              {editing ? (
                <div className="a-underlay space-y-3 rounded-md p-3">
                  <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                    Tarifs négociés (HT TND)
                  </p>
                  <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                    Priorité portail / suggestion ADV — avant dernier prix
                    commande.
                  </p>
                  {(editing.prices ?? []).length > 0 ? (
                    <ul className="space-y-1.5 text-[length:var(--a-text-sm)]">
                      {(editing.prices as CustomerPrice[]).map((p) => (
                        <li
                          key={p.id}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="min-w-0 truncate">
                            {p.productSku ?? "SKU"} · {p.productName ?? "—"}
                          </span>
                          <span className="a-mono shrink-0 a-tabular">
                            {p.unitPriceHt} {p.currency}
                          </span>
                          <AButton
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={priceBusy}
                            onClick={() => void onDeletePrice(p.productId)}
                          >
                            Retirer
                          </AButton>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      Aucun tarif agréé.
                    </p>
                  )}
                  <div className="grid gap-2 sm:grid-cols-[1fr_7rem_auto]">
                    <select
                      className={softSelect}
                      value={priceProductId}
                      onChange={(e) => setPriceProductId(e.target.value)}
                    >
                      <option value="">Produit…</option>
                      {priceProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} · {p.name}
                        </option>
                      ))}
                    </select>
                    <AInput
                      value={priceHt}
                      onChange={(e) => setPriceHt(e.target.value)}
                      inputMode="decimal"
                      placeholder="0.000"
                      className="a-mono"
                    />
                    <AButton
                      type="button"
                      size="sm"
                      disabled={priceBusy || !priceProductId || !priceHt}
                      onClick={() => void onSavePrice()}
                    >
                      Enregistrer
                    </AButton>
                  </div>
                </div>
              ) : null}
            </AFormSection>

            <AFormSection
              title="Suppléments produit"
              description="Taxes supplémentaires appliquées automatiquement sur les factures de ce client (ex. taxe burrata au kg)."
            >
              {supplementCatalog.length === 0 ? (
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Aucun supplément actif — configurez-les dans{" "}
                  <Link
                    href="/tax/supplements"
                    className="text-a-accent hover:underline"
                  >
                    Fiscalités › Suppléments
                  </Link>
                  .
                </p>
              ) : (
                <div className="space-y-2">
                  {supplementCatalog.map((s) => (
                    <label
                      key={s.id}
                      className="flex items-start gap-2 text-[length:var(--a-text-sm)]"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={selectedSupplementIds.includes(s.id)}
                        onChange={() => toggleSupplement(s.id)}
                      />
                      <span>
                        <span className="font-medium">{s.code}</span>
                        {" · "}
                        {s.label}
                        <span className="block text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {formatSupplementScope(s, locale)}
                        </span>
                      </span>
                    </label>
                  ))}
                  <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    Seuls les suppléments actifs et valides à la date de facture
                    sont appliqués, sur les produits concernés. Le montant suit
                    le type de calcul du supplément (fixe par facture,
                    pourcentage du HT ou montant par unité facturée).
                  </p>
                </div>
              )}
            </AFormSection>

            <AFormSection title="Document BL / Facture">
              <FulfillmentDocToggle
                value={form.fulfillmentDoc}
                onChange={(fulfillmentDoc) =>
                  setForm({ ...form, fulfillmentDoc })
                }
                hint="Titre imprimé — même contenu, même compta. Défaut : bon de livraison."
              />
            </AFormSection>

            <AFormSection
              title="Contact"
              description={
                editing
                  ? "Ajouter un contact"
                  : "Contact initial (optionnel)"
              }
            >
              <Field label="Nom contact">
                <AInput
                  value={form.contactName}
                  onChange={(e) =>
                    setForm({ ...form, contactName: e.target.value })
                  }
                />
              </Field>
              <Field label="Téléphone">
                <AInput
                  value={form.contactPhone}
                  onChange={(e) =>
                    setForm({ ...form, contactPhone: e.target.value })
                  }
                />
              </Field>
              <Field label="WhatsApp">
                <AInput
                  value={form.contactWhatsapp}
                  onChange={(e) =>
                    setForm({ ...form, contactWhatsapp: e.target.value })
                  }
                  placeholder="Ex. 216XXXXXXXX"
                />
              </Field>
              <Field label="Email">
                <AInput
                  value={form.contactEmail}
                  onChange={(e) =>
                    setForm({ ...form, contactEmail: e.target.value })
                  }
                />
              </Field>
              {editing?.contacts && editing.contacts.length > 0 ? (
                <div className="space-y-1 text-[length:var(--a-text-sm)]">
                  <p className="text-a-fg-muted">Contacts existants</p>
                  {editing.contacts.map((c) => (
                    <p key={c.id} className="text-a-fg">
                      {c.name}
                      {c.phone ? ` · ${c.phone}` : ""}
                      {c.whatsapp ? ` · WA ${c.whatsapp}` : ""}
                      {c.email ? ` · ${c.email}` : ""}
                    </p>
                  ))}
                </div>
              ) : null}
            </AFormSection>

            <AFormSection
              title="Salubrité"
              description="Canaux d’envoi depuis Stock → Certificat. Contacts e-mail / WhatsApp ci-dessus."
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-[length:var(--a-text-sm)] text-a-fg">
                  Outlook
                </span>
                <ASwitch
                  size="sm"
                  label="Outlook salubrité"
                  checked={form.salubritaEmail}
                  onCheckedChange={(v) =>
                    setForm({ ...form, salubritaEmail: v })
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[length:var(--a-text-sm)] text-a-fg">
                  WhatsApp
                </span>
                <ASwitch
                  size="sm"
                  label="WhatsApp salubrité"
                  checked={form.salubritaWhatsapp}
                  onCheckedChange={(v) =>
                    setForm({ ...form, salubritaWhatsapp: v })
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[length:var(--a-text-sm)] text-a-fg">
                  Portail client
                </span>
                <ASwitch
                  size="sm"
                  label="Portail salubrité"
                  checked={form.salubritaPortal}
                  onCheckedChange={(v) =>
                    setForm({ ...form, salubritaPortal: v })
                  }
                />
              </div>
            </AFormSection>

            {editing?.blocked ? (
              <p className="text-[length:var(--a-text-sm)] text-[color:var(--a-danger)]">
                Client bloqué
                {editing.blockedReason ? ` — ${editing.blockedReason}` : ""}
              </p>
            ) : null}

            {formError ? (
              <p className="text-[length:var(--a-text-sm)] text-[color:var(--a-danger)]">
                {formError}
              </p>
            ) : null}
          </div>
        ) : null}
      </ADrawer>

      <DocumentContextMenu state={menu.state} onClose={menu.close} />
    </div>
  );
}

function formatSupplementScope(s: TaxSupplement, locale: string): string {
  const value =
    s.calcMethod === "RATE"
      ? `${formatIntlDecimal(s.value / 100, locale, 2)} % du HT`
      : s.calcMethod === "QTY"
        ? `${formatIntlDecimal(s.value / 1000, locale)} TND / ${s.unit ?? "unité"}`
        : `${formatIntlDecimal(s.value / 1000, locale)} TND par facture`;
  const products =
    s.productIds.length === 0
      ? "tous produits"
      : `${s.productIds.length} produit${s.productIds.length > 1 ? "s" : ""}`;
  return `${value} · ${products}`;
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return <AField label={label} hint={hint}>{children}</AField>;
}

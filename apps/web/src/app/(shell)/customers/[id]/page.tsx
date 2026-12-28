"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  AContextPanel,
  ADetailGrid,
  ADrawer,
  AErrorState,
  AForbiddenState,
  AInput,
  AOverflowMenu,
  APageBody,
  AScreenHeader,
  ASkeleton,
  ASwitch,
  ATabs,
  type AOverflowItem,
} from "@/components/a";
import { FulfillmentDocToggle } from "@/components/fulfillment-doc-toggle";
import { CustomerAddressesSection } from "./customer-addresses-section";
import { CustomerContactsSection } from "./customer-contacts-section";
import { CustomerDocumentsTab } from "./customer-documents-tab";
import { CustomerCommunicationsTab } from "./customer-communications-tab";
import { CustomerHistoryTab } from "./customer-history-tab";
import { CustomerFiscalPanel, useCustomerFiscal } from "./customer-fiscal-panel";
import {
  CustomerOverviewSections,
  INVOICE_PRINT_HELP,
  INVOICE_PRINT_LABELS,
} from "./customer-overview-sections";
import { CustomerPortalSection } from "./customer-portal-section";
import { CustomerPricesSection } from "./customer-prices-section";
import { CustomerRecentsSection } from "./customer-recents-section";
import { CustomerRiskPanels } from "./customer-risk-panels";
import {
  CUSTOMER_INVOICE_PRINT_FIELDS,
  type CustomerInvoicePrintSettings,
  STATUS_LABELS,
  blockCustomer,
  fetchCustomerFiscal,
  fetchCustomerSummary,
  fetchCustomerTimeline,
  fetchCustomerZones,
  fetchPortalMemberships,
  setCustomerCredit,
  unblockCustomer,
  updateCustomer,
  type Customer,
  type CustomerStatus,
  type CustomerSummary,
  type CustomerTimelineItem,
  type CustomerZone,
  type FulfillmentDoc,
  type PortalMembership,
} from "@/lib/customers";
import { softSelect } from "@/lib/d294-ui";

type Load =
  | { kind: "loading" }
  | { kind: "ok"; data: CustomerSummary }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type FicheTab = "overview" | "history" | "documents" | "communications";

type EditForm = {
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
  status: CustomerStatus;
  salubritaEmail: boolean;
  salubritaWhatsapp: boolean;
  salubritaPortal: boolean;
  enableCreditControl: boolean;
  alertBeforeCreditLimit: boolean;
  blockOnCreditLimit: boolean;
  allowExceptionalOverride: boolean;
  blockOnCriticalOverdue: boolean;
  notifyResponsible: boolean;
  fulfillmentDoc: FulfillmentDoc;
  invoicePrintSettings: CustomerInvoicePrintSettings;
};

const LIFECYCLE_STATUSES: CustomerStatus[] = [
  "ACTIVE",
  "INACTIVE",
  "PROSPECT",
  "ON_HOLD",
  "ARCHIVED",
];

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

export default function Customer360Page() {
  const params = useParams();
  const router = useRouter();
  const id = typeof params.id === "string" ? params.id : "";
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [timeline, setTimeline] = useState<CustomerTimelineItem[]>([]);
  const [zones, setZones] = useState<CustomerZone[]>([]);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<FicheTab>("overview");

  useEffect(() => {
    const requested = searchParams.get("tab");
    if (
      requested === "history" ||
      requested === "documents" ||
      requested === "communications"
    ) {
      setTab(requested);
    }
  }, [searchParams]);

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const [memberships, setMemberships] = useState<PortalMembership[]>([]);

  const fiscalModel = useCustomerFiscal(id);
  const { applyFiscalResult } = fiscalModel;

  const load = useCallback(async () => {
    if (!id) {
      setState({ kind: "error", message: "Identifiant manquant." });
      return;
    }
    setState({ kind: "loading" });
    const [summaryRes, timelineRes, memRes, fiscalRes] = await Promise.all([
      fetchCustomerSummary(id),
      fetchCustomerTimeline(id, { limit: 20 }),
      fetchPortalMemberships(id),
      fetchCustomerFiscal(id),
    ]);
    if (!summaryRes.ok) {
      if (summaryRes.status === 403) {
        setState({ kind: "forbidden", message: summaryRes.message });
        return;
      }
      setState({
        kind: "error",
        message:
          summaryRes.status === 404
            ? "Client introuvable."
            : summaryRes.message,
      });
      return;
    }
    setState({ kind: "ok", data: summaryRes.data });
    setTimeline(timelineRes.ok ? timelineRes.data.items : []);
    setMemberships(memRes.ok ? memRes.data.items : []);
    applyFiscalResult(fiscalRes);
    const requested = new URLSearchParams(window.location.search).get("tab");
    setTab(
      requested === "history" ||
        requested === "documents" ||
        requested === "communications"
        ? requested
        : "overview",
    );
    setActionError(null);
  }, [id, applyFiscalResult]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void (async () => {
      const z = await fetchCustomerZones();
      if (z.ok) setZones(z.data);
    })();
  }, []);

  const summary = state.kind === "ok" ? state.data : null;
  const customer = summary?.customer ?? null;

  function openEdit(c: Customer) {
    setEditForm({
      legalName: c.legalName,
      nickname: c.nickname ?? "",
      taxId: c.taxId ?? "",
      salesRep: c.salesRep ?? "",
      paymentTerms: c.paymentTerms ?? "",
      bankName: c.bankName ?? "",
      rib: c.rib ?? "",
      iban: c.iban ?? "",
      creditLimit: c.creditLimit ?? "",
      zoneId: c.zoneId ?? "",
      status: c.status,
      salubritaEmail: c.salubritaEmail,
      salubritaWhatsapp: c.salubritaWhatsapp,
      salubritaPortal: c.salubritaPortal,
      enableCreditControl: c.enableCreditControl ?? false,
      alertBeforeCreditLimit: c.alertBeforeCreditLimit ?? true,
      blockOnCreditLimit: c.blockOnCreditLimit ?? false,
      allowExceptionalOverride: c.allowExceptionalOverride ?? false,
      blockOnCriticalOverdue: c.blockOnCriticalOverdue ?? false,
      notifyResponsible: c.notifyResponsible ?? false,
      fulfillmentDoc: c.fulfillmentDoc ?? "DELIVERY_NOTE",
      invoicePrintSettings: { ...c.invoicePrintSettings },
    });
    setEditError(null);
    setEditOpen(true);
  }

  async function onSaveEdit() {
    if (!customer || !editForm) return;
    setBusy(true);
    setEditError(null);
    const res = await updateCustomer(customer.id, {
      legalName: editForm.legalName.trim(),
      nickname: editForm.nickname.trim() || undefined,
      taxId: editForm.taxId.trim() || undefined,
      salesRep: editForm.salesRep.trim() || undefined,
      paymentTerms: editForm.paymentTerms.trim() || null,
      bankName: editForm.bankName.trim() || null,
      rib: editForm.rib.trim() || null,
      iban: editForm.iban.trim() || null,
      invoicePrintSettings: editForm.invoicePrintSettings,
      zoneId: editForm.zoneId || null,
      status: editForm.status,
      salubritaEmail: editForm.salubritaEmail,
      salubritaWhatsapp: editForm.salubritaWhatsapp,
      salubritaPortal: editForm.salubritaPortal,
      enableCreditControl: editForm.enableCreditControl,
      alertBeforeCreditLimit: editForm.alertBeforeCreditLimit,
      blockOnCreditLimit: editForm.blockOnCreditLimit,
      allowExceptionalOverride: editForm.allowExceptionalOverride,
      blockOnCriticalOverdue: editForm.blockOnCriticalOverdue,
      notifyResponsible: editForm.notifyResponsible,
      fulfillmentDoc: editForm.fulfillmentDoc,
      version: customer.version,
    });
    if (!res.ok) {
      setBusy(false);
      setEditError(res.message);
      return;
    }
    let version = res.data.version;
    const nextCredit = editForm.creditLimit.trim();
    const prevCredit = customer.creditLimit ?? "";
    if (nextCredit !== prevCredit) {
      const creditRes = await setCustomerCredit(customer.id, {
        creditLimit: nextCredit || "0",
        version,
      });
      if (!creditRes.ok) {
        setBusy(false);
        setEditError(creditRes.message);
        await load();
        return;
      }
      version = creditRes.data.version;
    }
    setBusy(false);
    setEditOpen(false);
    await load();
  }

  const onToggleBlock = useCallback(async () => {
    if (!customer) return;
    setBusy(true);
    setActionError(null);
    const res = customer.blocked
      ? await unblockCustomer(customer.id, { version: customer.version })
      : await blockCustomer(customer.id, {
          reason: "Blocage manuel (fiche 360)",
          version: customer.version,
        });
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    await load();
  }, [customer, load]);

  const overflowItems = useMemo((): AOverflowItem[] => {
    if (!customer) return [];
    return [
      {
        id: "sales",
        label: "Nouvelle commande",
        onSelect: () =>
          router.push(`/sales?customerId=${encodeURIComponent(customer.id)}`),
      },
      {
        id: "finance",
        label: "Hub finance",
        onSelect: () =>
          router.push(`/finance?customerId=${encodeURIComponent(customer.id)}`),
      },
      {
        id: "block",
        label: customer.blocked ? "Débloquer" : "Bloquer",
        danger: !customer.blocked,
        disabled: busy,
        onSelect: () => void onToggleBlock(),
      },
    ];
  }, [customer, busy, router, onToggleBlock]);

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        breadcrumb={
          <Link href="/customers" className="hover:text-a-fg">
            Clients
          </Link>
        }
        kicker="Clients · 360"
        title={
          customer
            ? customer.nickname
              ? `${customer.code} — ${customer.nickname}`
              : customer.code
            : "Client"
        }
        description={
          customer
            ? `${customer.legalName}${customer.taxId ? ` · MF ${customer.taxId}` : ""}`
            : "Fiche — synthèse, documents, communication (D244)."
        }
        status={
          customer ? (
            customer.blocked ? (
              <ABadge tone="danger">Bloqué</ABadge>
            ) : (
              <ABadge tone="success">
                {STATUS_LABELS[customer.status] ?? customer.status}
              </ABadge>
            )
          ) : undefined
        }
        primary={
          customer ? (
            <>
              <AButton
                type="button"
                size="sm"
                onClick={() => {
                  router.push(
                    `/finance/payments?source=authority_x&create=1&customerId=${customer.id}&customerName=${encodeURIComponent(customer.legalName)}`,
                  );
                }}
              >
                Encaisser
              </AButton>
              <AButton
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => openEdit(customer)}
              >
                Éditer
              </AButton>
            </>
          ) : undefined
        }
        more={
          overflowItems.length > 0 ? (
            <AOverflowMenu items={overflowItems} />
          ) : undefined
        }
      />

      <APageBody>
        {actionError ? (
          <p className="text-[length:var(--a-text-sm)] text-a-danger">
            {actionError}
          </p>
        ) : null}

        {state.kind === "loading" ? (
          <div className="space-y-3">
            <ASkeleton className="h-8 w-48" />
            <ASkeleton className="h-40 w-full" />
          </div>
        ) : null}

        {state.kind === "forbidden" ? (
          <AForbiddenState message={state.message} />
        ) : null}

        {state.kind === "error" ? (
          <AErrorState message={state.message} onRetry={() => void load()} />
        ) : null}

        {summary && customer ? (
          <ADetailGrid
            primary={
              <>
                {customer.blocked ? (
                  <div className="a-underlay space-y-1 px-3 py-2 text-[length:var(--a-text-sm)]">
                    <p className="font-medium text-a-danger">Client bloqué</p>
                    <p className="text-a-fg-muted">
                      {customer.blockedReason?.trim() ||
                        "Aucun motif renseigné."}
                      {customer.blockedAt
                        ? ` · depuis ${customer.blockedAt.slice(0, 10)}`
                        : ""}
                    </p>
                  </div>
                ) : null}

                <ATabs
                  variant="underline"
                  ariaLabel="Sections fiche client"
                  value={tab}
                  onValueChange={(id) => setTab(id as FicheTab)}
                  items={[
                    { id: "overview", label: "Synthèse" },
                    { id: "history", label: "Historique" },
                    { id: "documents", label: "Documents" },
                    { id: "communications", label: "Communication" },
                  ]}
                />

                <CustomerRiskPanels summary={summary} />

                {tab === "overview" ? (
                  <>
                <CustomerOverviewSections
                  customer={customer}
                  summary={summary}
                  memberships={memberships}
                />

                <CustomerFiscalPanel model={fiscalModel} />

                <CustomerPortalSection
                  customer={customer}
                  memberships={memberships}
                  busy={busy}
                  setBusy={setBusy}
                  onChanged={load}
                  onActionError={setActionError}
                />

                <CustomerContactsSection
                  customer={customer}
                  busy={busy}
                  setBusy={setBusy}
                  onChanged={load}
                />

                <CustomerAddressesSection
                  customer={customer}
                  busy={busy}
                  setBusy={setBusy}
                  onChanged={load}
                  onActionError={setActionError}
                />

                <CustomerPricesSection customer={customer} onChanged={load} />

                <CustomerRecentsSection summary={summary} timeline={timeline} />
                  </>
                ) : null}

                <CustomerHistoryTab
                  key={`history-${id}`}
                  customerId={id}
                  customerCode={customer.code}
                  active={tab === "history"}
                />

                <CustomerDocumentsTab
                  key={`documents-${id}`}
                  customerId={id}
                  active={tab === "documents"}
                />

                <CustomerCommunicationsTab
                  key={`communications-${id}`}
                  customerId={id}
                  active={tab === "communications"}
                />
              </>
            }
            context={
              <AContextPanel title="Actions rapides">
                <ul className="space-y-2 text-[length:var(--a-text-sm)]">
                  <li>
                    <button
                      type="button"
                      className="text-a-accent hover:underline"
                      onClick={() => openEdit(customer)}
                    >
                      Éditer la fiche
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className="text-a-accent hover:underline"
                      onClick={() => setTab("history")}
                    >
                      Historique / relevé
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className="text-a-accent hover:underline"
                      onClick={() => setTab("documents")}
                    >
                      Documents
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className="text-a-accent hover:underline"
                      onClick={() => setTab("communications")}
                    >
                      Communication
                    </button>
                  </li>
                  <li>
                    <Link
                      href={`/sales?customerId=${encodeURIComponent(customer.id)}`}
                      className="text-a-accent hover:underline"
                    >
                      Nouvelle commande
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={`/finance?customerId=${encodeURIComponent(customer.id)}`}
                      className="text-a-accent hover:underline"
                    >
                      Créances / aging
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={`/finance/invoices?customerId=${encodeURIComponent(customer.id)}`}
                      className="text-a-accent hover:underline"
                    >
                      Factures
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={`/finance/payments?customerId=${encodeURIComponent(customer.id)}`}
                      className="text-a-accent hover:underline"
                    >
                      Encaissements
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/delivery"
                      className="text-a-accent hover:underline"
                    >
                      Livraisons
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/customers"
                      className="text-a-accent hover:underline"
                    >
                      Retour liste
                    </Link>
                  </li>
                </ul>
              </AContextPanel>
            }
          />
        ) : null}
      </APageBody>

      <ADrawer
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Éditer client"
        description="Identité, crédit, salubrité, toggles"
        footer={
          <div className="flex justify-end gap-2">
            <AButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEditOpen(false)}
            >
              Annuler
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy || !editForm}
              onClick={() => void onSaveEdit()}
            >
              {busy ? "…" : "Enregistrer"}
            </AButton>
          </div>
        }
      >
        {editForm ? (
          <div className="space-y-4 p-4">
            <Field label="Raison sociale">
              <AInput
                value={editForm.legalName}
                onChange={(e) =>
                  setEditForm({ ...editForm, legalName: e.target.value })
                }
              />
            </Field>
            <Field label="Surnom">
              <AInput
                value={editForm.nickname}
                onChange={(e) =>
                  setEditForm({ ...editForm, nickname: e.target.value })
                }
              />
            </Field>
            <Field label="Matricule fiscal">
              <AInput
                value={editForm.taxId}
                onChange={(e) =>
                  setEditForm({ ...editForm, taxId: e.target.value })
                }
              />
            </Field>
            <Field label="Commercial">
              <AInput
                value={editForm.salesRep}
                onChange={(e) =>
                  setEditForm({ ...editForm, salesRep: e.target.value })
                }
              />
            </Field>
            <Field label="Conditions de paiement">
              <AInput
                value={editForm.paymentTerms}
                onChange={(e) =>
                  setEditForm({ ...editForm, paymentTerms: e.target.value })
                }
              />
            </Field>
            <Field label="Plafond crédit (TND)">
              <AInput
                className="a-mono"
                value={editForm.creditLimit}
                onChange={(e) =>
                  setEditForm({ ...editForm, creditLimit: e.target.value })
                }
                inputMode="decimal"
              />
            </Field>
            <Field label="Banque">
              <AInput
                placeholder="Nom de la banque"
                value={editForm.bankName}
                onChange={(e) =>
                  setEditForm({ ...editForm, bankName: e.target.value })
                }
              />
            </Field>
            <Field label="RIB">
              <AInput
                value={editForm.rib}
                onChange={(e) =>
                  setEditForm({ ...editForm, rib: e.target.value })
                }
              />
            </Field>
            <Field label="IBAN">
              <AInput
                value={editForm.iban}
                onChange={(e) =>
                  setEditForm({ ...editForm, iban: e.target.value })
                }
              />
            </Field>
            <Field label="Statut cycle de vie">
              <select
                className={softSelect}
                value={editForm.status}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    status: e.target.value as CustomerStatus,
                  })
                }
              >
                {LIFECYCLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Zone">
              <select
                className={softSelect}
                value={editForm.zoneId}
                onChange={(e) =>
                  setEditForm({ ...editForm, zoneId: e.target.value })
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

            <div className="space-y-3 a-underlay p-3">
              <p className="text-[length:var(--a-text-sm)] font-medium">
                Salubrité
              </p>
              <ToggleRow
                label="Outlook"
                checked={editForm.salubritaEmail}
                onChange={(v) =>
                  setEditForm({ ...editForm, salubritaEmail: v })
                }
              />
              <ToggleRow
                label="WhatsApp"
                checked={editForm.salubritaWhatsapp}
                onChange={(v) =>
                  setEditForm({ ...editForm, salubritaWhatsapp: v })
                }
              />
              <ToggleRow
                label="Portail"
                checked={editForm.salubritaPortal}
                onChange={(v) =>
                  setEditForm({ ...editForm, salubritaPortal: v })
                }
              />
            </div>

            <FulfillmentDocToggle
              value={editForm.fulfillmentDoc}
              onChange={(fulfillmentDoc) =>
                setEditForm({ ...editForm, fulfillmentDoc })
              }
              hint="Titre imprimé (facture ou bon de livraison) — même contenu, même compta. Modifiable à chaque document."
            />

            <section className="space-y-3 a-underlay p-3">
              <h3 className="text-[length:var(--a-text-sm)] font-medium">
                Facturation — rubriques imprimées
              </h3>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {INVOICE_PRINT_HELP}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {CUSTOMER_INVOICE_PRINT_FIELDS.map((field) => (
                  <Field key={field} label={INVOICE_PRINT_LABELS[field]}>
                    <AInput
                      value={editForm.invoicePrintSettings[field] ?? ""}
                      maxLength={160}
                      disabled={busy}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          invoicePrintSettings: {
                            ...editForm.invoicePrintSettings,
                            [field]: e.target.value,
                          },
                        })
                      }
                    />
                  </Field>
                ))}
              </div>
            </section>

            <div className="space-y-3 a-underlay p-3">
              <p className="text-[length:var(--a-text-sm)] font-medium">
                Contrôle crédit
              </p>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Toggles locaux — pas de barème inventé. Le blocage ops reste le
                flag Bloqué.
              </p>
              <ToggleRow
                label="Activer le contrôle"
                checked={editForm.enableCreditControl}
                onChange={(v) =>
                  setEditForm({ ...editForm, enableCreditControl: v })
                }
              />
              <ToggleRow
                label="Alerte avant plafond"
                checked={editForm.alertBeforeCreditLimit}
                onChange={(v) =>
                  setEditForm({ ...editForm, alertBeforeCreditLimit: v })
                }
              />
              <ToggleRow
                label="Bloquer au plafond"
                checked={editForm.blockOnCreditLimit}
                onChange={(v) =>
                  setEditForm({ ...editForm, blockOnCreditLimit: v })
                }
              />
              <ToggleRow
                label="Override exceptionnel"
                checked={editForm.allowExceptionalOverride}
                onChange={(v) =>
                  setEditForm({ ...editForm, allowExceptionalOverride: v })
                }
              />
              <ToggleRow
                label="Bloquer si échu critique"
                checked={editForm.blockOnCriticalOverdue}
                onChange={(v) =>
                  setEditForm({ ...editForm, blockOnCriticalOverdue: v })
                }
              />
              <ToggleRow
                label="Notifier le responsable"
                checked={editForm.notifyResponsible}
                onChange={(v) =>
                  setEditForm({ ...editForm, notifyResponsible: v })
                }
              />
            </div>

            {editError ? (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {editError}
              </p>
            ) : null}
          </div>
        ) : null}
      </ADrawer>

    </div>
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

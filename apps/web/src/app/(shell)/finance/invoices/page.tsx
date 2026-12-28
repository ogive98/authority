"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  Ban,
  BookCheck,
  BookX,
  CheckSquare,
  Download,
  Eye,
  FileCheck2,
  FileMinus2,
  Pencil,
  Printer,
  Scale,
  Send,
  Sigma,
  Trash2,
} from "lucide-react";
import {
  ABadge,
  AButton,
  ACombobox,
  ADrawer,
  AEmptyState,
  AErrorState,
  AField,
  AFilterBar,
  AForbiddenState,
  AFormSection,
  AInput,
  AListUtilities,
  AOverflowMenu,
  APageBody,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  erpListDescription,
  type AComboboxOption,
  useAConfirm,
} from "@/components/a";
import { FulfillmentDocToggle } from "@/components/fulfillment-doc-toggle";
import { DocumentActions } from "@/components/document-actions";
import {
  DocumentContextMenu,
  DocumentTotalsDialog,
  useDocumentContextMenu,
  type DocumentMenuAction,
  type DocumentTotals,
  type DocumentTotalsRow,
  type DocumentTotalsSection,
} from "@/components/document-context-menu";
import { DispatchDialog } from "@/components/dispatch-dialog";
import { InvoiceWeighDialog } from "@/components/invoice-weigh-dialog";
import type { DispatchTarget } from "@/lib/dispatch";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";
import {
  fetchCustomers,
  FULFILLMENT_DOC_LABELS,
  type FulfillmentDoc,
} from "@/lib/customers";
import {
  INVOICE_STATUS_LABELS,
  accountInvoice,
  cancelInvoice,
  createInvoice,
  deleteInvoice,
  downloadInvoicePdf,
  fetchInvoice,
  fetchInvoices,
  invoiceBadgeTone,
  issueInvoice,
  openInvoicePdf,
  type FinInvoice,
  type InvoiceStatus,
} from "@/lib/finance";
import { deaccountInvoice } from "@/lib/accounting";
import { fetchSalesDrivers, type SalesDriver } from "@/lib/sales";
import { fetchTaxCodes, formatRateBps, type TaxCode } from "@/lib/tax";
import {
  fetchProductFiscal,
  fetchProducts,
  type Product,
} from "@/lib/products";
import { ExpertiseHintsStrip } from "@/components/expertise-hints-strip";
import { softSelect } from "@/lib/d294-ui";
import { ATabs } from "@/components/a/a-tabs";
import { useMeGrants } from "@/hooks/use-me-grants";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal } from "@/lib/i18n/format";

const STATUS_FILTERS: { id: "" | InvoiceStatus; label: string }[] = [
  { id: "", label: "Tout" },
  { id: "DRAFT", label: "Brouillon" },
  { id: "ISSUED", label: "Émise" },
  { id: "CANCELLED", label: "Annulée" },
];

function glLabel(status: FinInvoice["glStatus"]): string {
  if (status === "POSTED") return "Comptabilisée";
  if (status === "REVERSED") return "Décomptabilisée";
  return "Non comptabilisée";
}

function glBadgeTone(
  status: FinInvoice["glStatus"],
): "success" | "warning" | "neutral" {
  if (status === "POSTED") return "success";
  if (status === "REVERSED") return "warning";
  return "neutral";
}

function money(value: number, locale: string): string {
  return formatIntlDecimal(value, locale);
}

function invoiceTotalsSection(
  invoices: FinInvoice[],
  label: string,
  locale: string,
): DocumentTotalsSection {
  const byCurrency = new Map<
    string,
    { ht: number; tax: number; total: number }
  >();
  for (const inv of invoices) {
    const entry = byCurrency.get(inv.currency) ?? {
      ht: 0,
      tax: 0,
      total: 0,
    };
    entry.ht += Number(inv.amountHt) || 0;
    entry.tax += Number(inv.amountTax) || 0;
    entry.total += Number(inv.amountTotal) || 0;
    byCurrency.set(inv.currency, entry);
  }
  const rows: DocumentTotalsRow[] = [];
  for (const [currency, sum] of byCurrency) {
    const suffix = byCurrency.size > 1 ? ` ${currency}` : "";
    rows.push({
      label: `Total HT${suffix}`,
      value: `${money(sum.ht, locale)} ${currency}`,
    });
    rows.push({ label: `TVA${suffix}`, value: `${money(sum.tax, locale)} ${currency}` });
    rows.push({
      label: `Total TTC${suffix}`,
      value: `${money(sum.total, locale)} ${currency}`,
      emphasis: true,
    });
  }
  return {
    label,
    rows:
      rows.length > 0
        ? rows
        : [{ label: "Aucun montant", value: "—" }],
  };
}

function totalsByCurrency(invoices: FinInvoice[], locale: string): string {
  const map = new Map<string, number>();
  for (const inv of invoices) {
    map.set(
      inv.currency,
      (map.get(inv.currency) ?? 0) + (Number(inv.amountTotal) || 0),
    );
  }
  const parts = [...map.entries()].map(
    ([currency, total]) => `${money(total, locale)} ${currency}`,
  );
  return parts.length > 0 ? parts.join(" + ") : "—";
}

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: FinInvoice[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type LineDraft = {
  description: string;
  qty: string;
  unitPriceHt: string;
  taxCodeId: string;
  productId: string;
  vatSource: "manual" | "product" | "stub";
};

type FormState = {
  customerId: string | null;
  customerLabel: string;
  fulfillmentDoc: FulfillmentDoc;
  dueDate: string;
  label: string;
  issue: boolean;
  lines: LineDraft[];
};

function emptyLine(taxCodeId = ""): LineDraft {
  return {
    description: "",
    qty: "1",
    unitPriceHt: "",
    taxCodeId,
    productId: "",
    vatSource: taxCodeId ? "stub" : "manual",
  };
}

export default function FinanceInvoicesPage() {
  return (
    <Suspense
      fallback={
        <APageBody>
          <ASkeleton className="h-10 w-48" />
          <ASkeleton className="h-10 w-full" />
        </APageBody>
      }
    >
      <FinanceInvoicesPageInner />
    </Suspense>
  );
}

function FinanceInvoicesPageInner() {
  const locale = useIntlLocale();
  const [confirm, confirmElement] = useAConfirm();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { grants } = useMeGrants();
  const canEdit = grants === null || grants.has("finance.ar.write");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [preview, setPreview] = useState<FinInvoice | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | InvoiceStatus>(() => {
    const s = searchParams.get("status");
    if (s === "DRAFT" || s === "ISSUED" || s === "CANCELLED") return s;
    return "";
  });
  const [driverFilter, setDriverFilter] = useState("");
  const driverRef = useRef("");
  const [drivers, setDrivers] = useState<SalesDriver[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dispatchTarget, setDispatchTarget] = useState<DispatchTarget | null>(
    null,
  );
  const [weighInvoiceId, setWeighInvoiceId] = useState<string | null>(null);
  const accountPending = useRef(false);
  const [busy, setBusy] = useState(false);
  const menu = useDocumentContextMenu();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [totals, setTotals] = useState<DocumentTotals | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [customerOpts, setCustomerOpts] = useState<AComboboxOption[]>([]);
  const [customerPrefs, setCustomerPrefs] = useState<
    Record<string, FulfillmentDoc>
  >({});
  const [customerLoading, setCustomerLoading] = useState(false);
  const [taxCodes, setTaxCodes] = useState<TaxCode[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    setPreview(null);
    setPreviewError(null);
    if (previewId) {
      void fetchInvoice(previewId).then((res) => {
        if (!active) return;
        if (res.ok) setPreview((prev) =>
          prev?.id === res.data.id && prev.version > res.data.version ? prev : res.data,
        );
        else setPreviewError(
          res.status === 403
            ? "Accès refusé : vous ne pouvez pas consulter cette facture (403)."
            : res.message,
        );
      });
    }
    return () => { active = false; };
  }, [previewId, previewRevision]);

  const load = useCallback(
    async (query?: string, status?: "" | InvoiceStatus, driver?: string) => {
      setState({ kind: "loading" });
      const driverId = driver ?? driverRef.current;
      const res = await fetchInvoices({
        q: query,
        status: status || undefined,
        driverId: driverId || undefined,
      });
      if (!res.ok) {
        if (res.status === 403) {
          setState({ kind: "forbidden", message: res.message });
          return;
        }
        setState({ kind: "error", message: res.message });
        return;
      }
      setState({ kind: "ok", items: res.data.items });
    },
    [],
  );

  useEffect(() => {
    void load("", statusFilter);
    // initial hydrate only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  useEffect(() => {
    void fetchSalesDrivers().then((res) => {
      if (res.ok) setDrivers(res.items);
    });
  }, []);

  function syncStatusUrl(next: "" | InvoiceStatus) {
    const sp = new URLSearchParams(searchParams.toString());
    if (next) sp.set("status", next);
    else sp.delete("status");
    const qs = sp.toString();
    router.replace(qs ? `/finance/invoices?${qs}` : "/finance/invoices", {
      scroll: false,
    });
  }

  useEffect(() => {
    const s = searchParams.get("status");
    const next: "" | InvoiceStatus =
      s === "DRAFT" || s === "ISSUED" || s === "CANCELLED" ? s : "";
    if (next !== statusFilter) {
      setStatusFilter(next);
      void load(q, next);
    }
    // sync from URL only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    void (async () => {
      const [taxRes, prodRes] = await Promise.all([
        fetchTaxCodes(),
        fetchProducts(),
      ]);
      if (taxRes.ok) setTaxCodes(taxRes.data.items);
      if (prodRes.ok) setProducts(prodRes.data.items);
    })();
  }, []);

  const refreshCustomers = useCallback(async (query: string) => {
    setCustomerLoading(true);
    const res = await fetchCustomers(query);
    setCustomerLoading(false);
    if (!res.ok) {
      setCustomerOpts([]);
      return;
    }
    setCustomerOpts(
      res.data.items.map((c) => ({
        id: c.id,
        label: `${c.code} — ${c.legalName}`,
      })),
    );
    setCustomerPrefs((prev) => {
      const next = { ...prev };
      for (const c of res.data.items) {
        next[c.id] = c.fulfillmentDoc ?? "DELIVERY_NOTE";
      }
      return next;
    });
  }, []);

  function scheduleCustomerSearch(text: string) {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      void refreshCustomers(text);
    }, 200);
  }

  function openCreate() {
    const defaultTax =
      taxCodes.find((c) => c.code === "TVA19")?.id ?? taxCodes[0]?.id ?? "";
    setFormError(null);
    setForm({
      customerId: null,
      customerLabel: "",
      fulfillmentDoc: "DELIVERY_NOTE",
      dueDate: "",
      label: "",
      issue: true,
      lines: [emptyLine(defaultTax)],
    });
    setDrawerOpen(true);
  }

  async function applyProductToLine(idx: number, productId: string) {
    if (!form) return;
    if (!productId) {
      const stub =
        taxCodes.find((c) => c.code === "TVA19")?.id ?? taxCodes[0]?.id ?? "";
      setForm({
        ...form,
        lines: form.lines.map((l, i) =>
          i === idx
            ? {
                ...l,
                productId: "",
                taxCodeId: stub,
                vatSource: stub ? "stub" : "manual",
              }
            : l,
        ),
      });
      return;
    }
    const product = products.find((p) => p.id === productId);
    const fiscal = await fetchProductFiscal(productId);
    const stub =
      taxCodes.find((c) => c.code === "TVA19")?.id ?? taxCodes[0]?.id ?? "";
    let taxCodeId = stub;
    let vatSource: LineDraft["vatSource"] = "stub";
    if (fiscal.ok && fiscal.data.profile.defaultVatTaxCodeId) {
      taxCodeId = fiscal.data.profile.defaultVatTaxCodeId;
      const notes = fiscal.data.profile.notes ?? "";
      vatSource = notes.includes("STUB_UNTIL_EXPERT") ? "stub" : "product";
    }
    setForm({
      ...form,
      lines: form.lines.map((l, i) =>
        i === idx
          ? {
              ...l,
              productId,
              description: l.description.trim()
                ? l.description
                : (product?.name ?? l.description),
              taxCodeId,
              vatSource,
            }
          : l,
      ),
    });
  }

  async function submit() {
    if (!form?.customerId) {
      setFormError("Sélectionnez un client.");
      return;
    }
    const lines = form.lines.map((l) => ({
      description: l.description.trim(),
      qty: Number(l.qty.replace(",", ".")),
      unitPriceHt: Number(l.unitPriceHt.replace(",", ".")),
      taxCodeId: l.taxCodeId || undefined,
      productId: l.productId || undefined,
    }));
    if (
      lines.length === 0 ||
      lines.some(
        (l) =>
          !l.description ||
          (!l.taxCodeId && !l.productId) ||
          !Number.isFinite(l.qty) ||
          l.qty <= 0 ||
          !Number.isFinite(l.unitPriceHt) ||
          l.unitPriceHt < 0,
      )
    ) {
      setFormError(
        "Chaque ligne : description, qté, PU HT, et produit ou code TVA.",
      );
      return;
    }
    setBusy(true);
    setFormError(null);
    const res = await createInvoice({
      customerId: form.customerId,
      lines,
      dueDate: form.dueDate || undefined,
      label: form.label.trim() || undefined,
      currency: "TND",
      issue: form.issue,
      fulfillmentDoc: form.fulfillmentDoc,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawerOpen(false);
    router.push(`/finance/invoices/${res.data.id}`);
  }

  async function onIssue(invoiceId: string) {
    setBusy(true);
    const res = await issueInvoice(invoiceId);
    setBusy(false);
    if (!res.ok) {
      setState({ kind: "error", message: res.message });
      return;
    }
    await load(q, statusFilter);
  }

  async function onCancel(invoiceId: string) {
    const ok = await confirm({
      risk: "money",
      title: "Annuler cette facture ?",
      consequence:
        "La créance ouverte sera clôturée et le GL décomptabilisé via Thunder.",
      confirmLabel: "Annuler la facture",
    });
    if (!ok) return;
    setBusy(true);
    const res = await cancelInvoice(invoiceId);
    setBusy(false);
    if (!res.ok) {
      setState({ kind: "error", message: res.message });
      return;
    }
    await load(q, statusFilter);
  }

  function updateInvoiceContext(updated: FinInvoice) {
    setState((prev) => prev.kind === "ok" ? {
      ...prev,
      items: prev.items.map((item) => item.id === updated.id && item.version <= updated.version ? updated : item),
    } : prev);
    setPreview((prev) => {
      if (previewId !== updated.id) return prev;
      return prev?.id === updated.id && prev.version > updated.version ? prev : updated;
    });
    if (previewId === updated.id) setPreviewError(null);
    setActionError(null);
  }

  async function onAccount(inv: FinInvoice) {
    if (busy || accountPending.current) return;
    accountPending.current = true;
    setBusy(true);
    setActionError(null);
    try {
      // Le backend vérifie les poids requis sur la version courante.
      const res = await accountInvoice(inv.id);
      if (!res.ok) {
        setActionError(res.message);
        return;
      }
      updateInvoiceContext(res.data);
    } finally {
      accountPending.current = false;
      setBusy(false);
    }
  }

  async function onDeaccount(inv: FinInvoice) {
    const ok = await confirm({
      risk: "money",
      title: `Décomptabiliser la facture ${inv.number} ?`,
      consequence: "Une écriture d’extourne sera postée.",
      confirmLabel: "Décomptabiliser",
    });
    if (!ok) return;
    setBusy(true);
    const res = await deaccountInvoice(inv.id);
    setBusy(false);
    if (!res.ok) {
      setState({ kind: "error", message: res.message });
      return;
    }
    if (res.data.outcome === "skipped") {
      setState({
        kind: "error",
        message: res.data.reason ?? "Décomptabilisation impossible.",
      });
      return;
    }
    await load(q, statusFilter);
  }

  async function onDelete(inv: FinInvoice) {
    const ok = await confirm({
      risk: "destroy",
      title: `Supprimer la facture ${inv.number} ?`,
      consequence: "Suppression douce (brouillon / annulée).",
      confirmLabel: "Supprimer",
    });
    if (!ok) return;
    setBusy(true);
    const res = await deleteInvoice(inv.id);
    setBusy(false);
    if (!res.ok) {
      setState({ kind: "error", message: res.message });
      return;
    }
    await load(q, statusFilter);
  }

  async function onPrint(inv: FinInvoice) {
    if (pdfBusy || inv.status !== "ISSUED") return;
    setPdfBusy(true);
    setActionError(null);
    const res = await openInvoicePdf(inv.id);
    setPdfBusy(false);
    if (!res.ok) setActionError(
      res.status === 403 ? "Accès au PDF refusé (403)." : res.message,
    );
  }

  async function onDownloadPdf(inv: FinInvoice) {
    if (pdfBusy || inv.status !== "ISSUED") return;
    setPdfBusy(true);
    setActionError(null);
    const res = await downloadInvoicePdf(inv.id);
    setPdfBusy(false);
    if (!res.ok) setActionError(
      res.status === 403 ? "Accès au PDF refusé (403)." : res.message,
    );
  }

  const visibleItems = state.kind === "ok" ? state.items : [];
  const selectedItems = visibleItems.filter((item) =>
    selectedIds.has(item.id),
  );

  function toggleSelect(invoiceId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(invoiceId)) next.delete(invoiceId);
      else next.add(invoiceId);
      return next;
    });
  }

  function openInvoiceTotals(inv: FinInvoice) {
    const withinSelection = selectedIds.has(inv.id);
    const sections = [invoiceTotalsSection([inv], `Facture ${inv.number}`, locale)];
    if (withinSelection && selectedItems.length > 1) {
      sections.push(
        invoiceTotalsSection(
          selectedItems,
          `Sélection · ${selectedItems.length} factures`,
          locale,
        ),
      );
    }
    setTotals({
      title: "Total facture",
      subtitle: [
        inv.customerName ?? inv.customerCode ?? null,
        INVOICE_STATUS_LABELS[inv.status],
        glLabel(inv.glStatus),
      ]
        .filter(Boolean)
        .join(" · "),
      sections,
      note: withinSelection
        ? undefined
        : "« Sélectionner » ou Ctrl+clic sur d'autres lignes pour cumuler plusieurs factures.",
    });
  }

  function invoiceMenuActions(inv: FinInvoice): DocumentMenuAction[] {
    const issued = inv.status === "ISSUED";
    const inSelection = selectedIds.has(inv.id);
    return [
      {
        id: "preview",
        label: "Aperçu",
        icon: <Eye />,
        onSelect: () => {
          setPreview(null);
          setPreviewError(null);
          setActionError(null);
          setPreviewId(inv.id);
        },
      },
      {
        id: "print",
        label: "Imprimer",
        hint: issued ? "PDF serveur" : "Facture émise requise",
        icon: <Printer />,
        disabled: !issued || pdfBusy,
        onSelect: () => void onPrint(inv),
      },
      {
        id: "download",
        label: "Télécharger le PDF",
        icon: <Download />,
        disabled: !issued || pdfBusy,
        onSelect: () => void onDownloadPdf(inv),
      },
      {
        id: "send",
        label: "Envoyer…",
        hint: "Portail · e-mail · WhatsApp",
        icon: <Send />,
        disabled: !issued,
        onSelect: () =>
          setDispatchTarget({
            kind: "invoice",
            id: inv.id,
            label: `Facture ${inv.number} · ${inv.customerName ?? inv.customerCode ?? "client"}`,
          }),
      },
      {
        id: "select",
        label: inSelection ? "Retirer de la sélection" : "Sélectionner",
        icon: <CheckSquare />,
        separatorBefore: true,
        onSelect: () => toggleSelect(inv.id),
      },
      {
        id: "total",
        label: "Total",
        hint: "Document + sélection",
        icon: <Sigma />,
        onSelect: () => openInvoiceTotals(inv),
      },
    ];
  }

  const previewInvoice = preview?.id === previewId ? preview : null;

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Finance"
        title="Factures"
        description={erpListDescription(
          state.kind === "ok" ? state.items.length : null,
          "HT / TVA / TTC · TVA produit · FODEC·timbre si Prefs VALIDATED",
        )}
        primary={
          <AButton type="button" size="sm" onClick={openCreate}>
            {LAYOUT_ACTIONS.newInvoice}
          </AButton>
        }
        more={
          <div className="flex flex-wrap items-center gap-2">
            {state.kind === "ok" ? (
              <DocumentActions
                filename="factures"
                rows={state.items.map((inv) => ({
                  numero: inv.number,
                  document: inv.label ?? "",
                  client: inv.customerName ?? inv.customerCode ?? "",
                  statut: inv.status,
                  comptabilite: glLabel(inv.glStatus),
                  ht: inv.amountHt,
                  tva: inv.amountTax,
                  ttc: inv.amountTotal,
                  echeance: inv.dueDate ?? "",
                }))}
                message={{
                  title: "Factures AUTHORITY",
                  lines: state.items.slice(0, 20).map(
                    (inv) =>
                      `${inv.number} · ${inv.customerName ?? inv.customerCode ?? "—"} · TTC ${inv.amountTotal} ${inv.currency}`,
                  ),
                }}
                link={typeof window !== "undefined" ? window.location.href : undefined}
              />
            ) : null}
            <AOverflowMenu
              items={[
              {
                id: "tax",
                label: "TVA Tunisie",
                onSelect: () => router.push("/tax"),
              },
              {
                id: "receivables",
                label: "Créances",
                onSelect: () => router.push("/finance"),
              },
              {
                id: "credit-notes",
                label: "Avoirs",
                onSelect: () => router.push("/finance/credit-notes"),
              },
              {
                id: "banking",
                label: "Banque",
                onSelect: () => router.push("/finance/banking"),
              },
            ]}
          />
          </div>
        }
      />
      <APageBody>
        <ExpertiseHintsStrip keys={["tax.fodec", "tax.timbre", "tax.ras", "tax.tej"]} />

        {actionError ? (
          <p role="alert" className="text-[length:var(--a-text-sm)] text-a-danger">
            {actionError}
          </p>
        ) : null}

        <AFilterBar
          search={
            <AInput
              id="inv-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="N° / libellé"
              aria-label="Recherche"
              onKeyDown={(e) => {
                if (e.key === "Enter") void load(q, statusFilter);
              }}
            />
          }
          filters={
            <div className="flex flex-wrap items-end gap-3">
              <ATabs
                ariaLabel="Filtrer par statut"
                value={statusFilter || "all"}
                onValueChange={(id) => {
                  const next = (id === "all" ? "" : id) as "" | InvoiceStatus;
                  setStatusFilter(next);
                  syncStatusUrl(next);
                  void load(q, next);
                }}
                items={STATUS_FILTERS.map((chip) => ({
                  id: chip.id || "all",
                  label: chip.label,
                }))}
              />
              <div className="space-y-1">
                <label className="a-field-label" htmlFor="inv-driver">
                  Livreur
                </label>
                <select
                  id="inv-driver"
                  className={softSelect}
                  title="Factures rattachées aux commandes de ce livreur"
                  value={driverFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDriverFilter(next);
                    driverRef.current = next;
                    void load(q, statusFilter, next);
                  }}
                >
                  <option value="">Tous les livreurs</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          }
          utilities={
            <AListUtilities onFilter={() => void load(q, statusFilter)} />
          }
        />

        {selectedItems.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 px-3 py-2">
            <p className="text-[length:var(--a-text-sm)] text-a-fg">
              <span className="font-medium">{selectedItems.length}</span>{" "}
              facture{selectedItems.length > 1 ? "s" : ""} sélectionnée
              {selectedItems.length > 1 ? "s" : ""}
              {" · "}
              <span className="a-mono a-tabular">
                {totalsByCurrency(selectedItems, locale)}
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <AButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  setTotals({
                    title: "Total sélection",
                    subtitle: `${selectedItems.length} facture${selectedItems.length > 1 ? "s" : ""}`,
                    sections: [
                      invoiceTotalsSection(
                        selectedItems,
                        `Sélection · ${selectedItems.length} factures`,
                        locale,
                      ),
                    ],
                  })
                }
              >
                <Sigma className="size-4" aria-hidden />
                Total
              </AButton>
              <AButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  setSelectedIds(new Set(visibleItems.map((inv) => inv.id)))
                }
              >
                Tout sélectionner
              </AButton>
              <AButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedIds(new Set())}
              >
                Effacer
              </AButton>
            </div>
          </div>
        ) : null}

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
            onRetry={() => void load(q, statusFilter)}
          />
        ) : null}
        {state.kind === "ok" && state.items.length === 0 ? (
          <AEmptyState
            title="Aucune facture"
            description="Créez une facture avec lignes et codes TVA."
            actionLabel={LAYOUT_ACTIONS.newInvoice}
            onAction={openCreate}
          />
        ) : null}
        {state.kind === "ok" && state.items.length > 0 ? (
          <ASoftTable className="min-w-[68rem]">
            <ASoftThead>
              <ASoftTr>
                <ASoftTh>N°</ASoftTh>
                <ASoftTh>Document</ASoftTh>
                <ASoftTh>Client</ASoftTh>
                <ASoftTh>Statut</ASoftTh>
                <ASoftTh>Comptabilité</ASoftTh>
                <ASoftTh numeric>HT</ASoftTh>
                <ASoftTh numeric>TVA</ASoftTh>
                <ASoftTh numeric>TTC</ASoftTh>
                <ASoftTh>Actions</ASoftTh>
              </ASoftTr>
            </ASoftThead>
            <tbody>
              {state.items.map((inv) => (
                <ASoftTr
                  key={inv.id}
                  tabIndex={0}
                  className={
                    selectedIds.has(inv.id) ? "bg-a-accent/10" : undefined
                  }
                  onContextMenu={(event) =>
                    menu.openFromEvent(event, invoiceMenuActions(inv), {
                      title: `Facture ${inv.number}`,
                      subtitle:
                        inv.customerName ?? inv.customerCode ?? undefined,
                    })
                  }
                  onKeyDown={(event) =>
                    menu.openFromKeyboard(event, invoiceMenuActions(inv), {
                      title: `Facture ${inv.number}`,
                      subtitle:
                        inv.customerName ?? inv.customerCode ?? undefined,
                    })
                  }
                  onTouchStart={(event) =>
                    menu.longPressStart(event, invoiceMenuActions(inv), {
                      title: `Facture ${inv.number}`,
                    })
                  }
                  onTouchMove={menu.longPressMove}
                  onTouchEnd={menu.longPressCancel}
                  onClick={(event) => {
                    if (menu.consumeSuppressedClick()) return;
                    if (event.ctrlKey || event.metaKey) {
                      event.preventDefault();
                      toggleSelect(inv.id);
                      return;
                    }
                    router.push(`/finance/invoices/${inv.id}`);
                  }}
                >
                  <ASoftTd>
                    <Link
                      href={`/finance/invoices/${inv.id}`}
                      className="a-mono font-medium text-a-accent hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {inv.number}
                    </Link>
                  </ASoftTd>
                  <ASoftTd>
                    {
                      FULFILLMENT_DOC_LABELS[
                        inv.fulfillmentDoc ?? "DELIVERY_NOTE"
                      ]
                    }
                  </ASoftTd>
                  <ASoftTd>
                    {inv.customerName ?? inv.customerCode ?? "—"}
                  </ASoftTd>
                  <ASoftTd>
                    <ABadge tone={invoiceBadgeTone(inv.status)}>
                      {INVOICE_STATUS_LABELS[inv.status]}
                    </ABadge>
                  </ASoftTd>
                  <ASoftTd>
                    <ABadge tone={glBadgeTone(inv.glStatus)}>
                      {glLabel(inv.glStatus)}
                    </ABadge>
                  </ASoftTd>
                  <ASoftTd numeric>{inv.amountHt ?? "—"}</ASoftTd>
                  <ASoftTd numeric>{inv.amountTax ?? "—"}</ASoftTd>
                  <ASoftTd numeric>
                    {inv.amountTotal} {inv.currency}
                  </ASoftTd>
                  <ASoftTd>
                    <div
                      className="flex flex-wrap items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <AButton
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setPreview(null);
                          setPreviewError(null);
                          setActionError(null);
                          setPreviewId(inv.id);
                        }}
                      >
                        <Eye className="size-4" aria-hidden />
                        Aperçu
                      </AButton>
                      {inv.status === "DRAFT" && canEdit ? (
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => router.push(`/finance/invoices/${inv.id}?edit=1`)}
                        >
                          <Pencil className="size-4" aria-hidden />
                          Modifier
                        </AButton>
                      ) : null}
                      {inv.status === "ISSUED" ? (
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-8 px-0"
                          title="Imprimer"
                          aria-label="Imprimer"
                          disabled={busy || pdfBusy}
                          onClick={() => void onPrint(inv)}
                        >
                          <Printer className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      {inv.status === "ISSUED" ? (
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-8 px-0"
                          title="Télécharger PDF"
                          aria-label="Télécharger PDF"
                          disabled={busy || pdfBusy}
                          onClick={() => void onDownloadPdf(inv)}
                        >
                          <Download className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      {inv.status === "ISSUED" ? (
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-8 px-0"
                          title="Envoyer (WhatsApp, e-mail, portail, messagerie)"
                          aria-label="Envoyer"
                          disabled={busy}
                          onClick={() =>
                            setDispatchTarget({
                              kind: "invoice",
                              id: inv.id,
                              label: `Facture ${inv.number} · ${inv.customerName ?? inv.customerCode ?? "client"}`,
                            })
                          }
                        >
                          <Send className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      {canEdit && inv.status !== "CANCELLED" && inv.lines.some((line) => line.weighAtInvoicing) ? (
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-8 px-0"
                          title="Saisir les poids"
                          aria-label="Pesée"
                          disabled={busy}
                          onClick={() => setWeighInvoiceId(inv.id)}
                        >
                          <Scale className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      {inv.status === "ISSUED" &&
                      inv.glStatus !== "POSTED" ? (
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-8 px-0"
                          title="Comptabiliser"
                          aria-label="Comptabiliser"
                          disabled={busy}
                          onClick={() => void onAccount(inv)}
                        >
                          <BookCheck className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      {inv.status === "ISSUED" &&
                      inv.glStatus === "POSTED" ? (
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-8 px-0"
                          title="Décomptabiliser"
                          aria-label="Décomptabiliser"
                          disabled={busy}
                          onClick={() => void onDeaccount(inv)}
                        >
                          <BookX className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      {inv.status === "DRAFT" ? (
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-8 px-0"
                          title="Émettre"
                          aria-label="Émettre"
                          disabled={busy}
                          onClick={() => void onIssue(inv.id)}
                        >
                          <FileCheck2 className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      {inv.status === "ISSUED" ? (
                        <AButton
                          asChild
                          variant="ghost"
                          size="sm"
                          className="size-8 px-0"
                          title="Créer un avoir"
                          aria-label="Créer un avoir"
                        >
                          <Link
                            href={`/finance/credit-notes?invoiceId=${encodeURIComponent(inv.id)}`}
                          >
                            <FileMinus2 className="size-4" aria-hidden />
                          </Link>
                        </AButton>
                      ) : null}
                      {inv.status === "DRAFT" || inv.status === "ISSUED" ? (
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-8 px-0"
                          title="Annuler la facture"
                          aria-label="Annuler la facture"
                          disabled={busy}
                          onClick={() => void onCancel(inv.id)}
                        >
                          <Ban className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      {inv.status === "DRAFT" || inv.status === "CANCELLED" ? (
                        <AButton
                          type="button"
                          variant="danger"
                          size="sm"
                          className="size-8 px-0"
                          title="Supprimer"
                          aria-label="Supprimer"
                          disabled={busy}
                          onClick={() => void onDelete(inv)}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                    </div>
                  </ASoftTd>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
        ) : null}
      </APageBody>

      <ADrawer
        open={previewId !== null}
        onOpenChange={(open) => { if (!open) setPreviewId(null); }}
        title={previewInvoice ? `Aperçu — ${previewInvoice.number}` : "Aperçu facture"}
        description="Valeurs enregistrées de la facture"
        className="max-w-4xl"
        footer={
          <div className="space-y-3">
            {actionError ? (
              <p role="alert" className="text-[length:var(--a-text-sm)] text-a-danger">
                {actionError}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <AButton type="button" variant="secondary" size="sm" onClick={() => setPreviewId(null)}>
                Fermer
              </AButton>
              {previewId ? (
                <>
                  <AButton asChild variant="secondary" size="sm">
                    <Link href={`/finance/invoices/${previewId}`}>Ouvrir la fiche</Link>
                  </AButton>
                  <AButton asChild variant="secondary" size="sm">
                    <Link href={`/finance/invoices/${previewId}#invoice-history`}>Journal</Link>
                  </AButton>
                </>
              ) : null}
              {previewInvoice?.status === "DRAFT" && canEdit ? (
                <AButton asChild size="sm">
                  <Link href={`/finance/invoices/${previewInvoice.id}?edit=1`}>
                    <Pencil className="size-4" aria-hidden /> Modifier
                  </Link>
                </AButton>
              ) : null}
              {previewInvoice?.status === "ISSUED" ? (
                <>
                  <AButton type="button" variant="secondary" size="sm" disabled={busy || pdfBusy} onClick={() => void onPrint(previewInvoice)}>
                    <Printer className="size-4" aria-hidden /> Imprimer
                  </AButton>
                  <AButton type="button" size="sm" disabled={busy || pdfBusy} onClick={() => void onDownloadPdf(previewInvoice)}>
                    <Download className="size-4" aria-hidden /> {pdfBusy ? "Chargement…" : "Télécharger PDF"}
                  </AButton>
                </>
              ) : null}
            </div>
          </div>
        }
      >
        {previewError ? (
          <div role="alert">
            <AErrorState message={previewError} retryable onRetry={() => setPreviewRevision((v) => v + 1)} />
          </div>
        ) : !previewInvoice ? (
          <div role="status" className="space-y-3">
            <p>Chargement de la facture…</p>
            <ASkeleton className="h-40 w-full" />
          </div>
        ) : (
          <div className="space-y-5">
            <AFormSection title="Identité">
              <dl className="grid gap-3 text-[length:var(--a-text-sm)] sm:grid-cols-2">
                <div><dt className="text-a-fg-muted">Numéro</dt><dd className="a-mono">{previewInvoice.number}</dd></div>
                <div><dt className="text-a-fg-muted">Client</dt><dd>{previewInvoice.customerName ?? "—"} <span className="a-mono">{previewInvoice.customerCode}</span></dd></div>
                <div><dt className="text-a-fg-muted">Statut</dt><dd><ABadge tone={invoiceBadgeTone(previewInvoice.status)}>{INVOICE_STATUS_LABELS[previewInvoice.status]}</ABadge></dd></div>
                <div><dt className="text-a-fg-muted">Comptabilité</dt><dd><ABadge tone={glBadgeTone(previewInvoice.glStatus)}>{glLabel(previewInvoice.glStatus)}</ABadge></dd></div>
                <div><dt className="text-a-fg-muted">Document</dt><dd>{FULFILLMENT_DOC_LABELS[previewInvoice.fulfillmentDoc ?? "DELIVERY_NOTE"]}</dd></div>
                <div><dt className="text-a-fg-muted">Libellé</dt><dd className="whitespace-pre-wrap break-words">{previewInvoice.label ?? "—"}</dd></div>
                <div><dt className="text-a-fg-muted">Échéance</dt><dd className="a-mono">{previewInvoice.dueDate ?? "—"}</dd></div>
                <div className="sm:col-span-2"><dt className="text-a-fg-muted">Notes</dt><dd className="whitespace-pre-wrap break-words">{previewInvoice.notes ?? "—"}</dd></div>
              </dl>
              {previewInvoice.status !== "DRAFT" ? (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  {previewInvoice.status === "ISSUED" ? "Facture émise verrouillée." : "Facture annulée verrouillée."} Seuls les brouillons sont modifiables.
                </p>
              ) : !canEdit ? (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">Vous n’avez pas la permission de modifier cette facture.</p>
              ) : null}
            </AFormSection>
            <AFormSection title="Lignes">
              {previewInvoice.lines.length > 0 ? (
                <ASoftTable className="min-w-[64rem]">
                  <ASoftThead>
                    <ASoftTr>
                      <ASoftTh>#</ASoftTh><ASoftTh>Description</ASoftTh><ASoftTh>Unité</ASoftTh><ASoftTh>Lot</ASoftTh>
                      <ASoftTh numeric>Qté</ASoftTh><ASoftTh numeric>PU HT</ASoftTh><ASoftTh numeric>Remise %</ASoftTh><ASoftTh>TVA</ASoftTh>
                      <ASoftTh numeric>HT</ASoftTh><ASoftTh numeric>Taxe</ASoftTh><ASoftTh numeric>TTC</ASoftTh>
                    </ASoftTr>
                  </ASoftThead>
                  <tbody>
                    {previewInvoice.lines.map((line) => (
                      <ASoftTr key={line.id}>
                        <ASoftTd>{line.lineNo}</ASoftTd><ASoftTd className="whitespace-pre-wrap">{line.description}</ASoftTd><ASoftTd>{line.uom ?? "—"}</ASoftTd><ASoftTd>{line.lot ?? "—"}</ASoftTd>
                        <ASoftTd numeric>{line.qty}</ASoftTd><ASoftTd numeric>{line.unitPriceHt}</ASoftTd><ASoftTd numeric>{line.discountPct ?? "—"}</ASoftTd><ASoftTd>{line.taxCode ?? "—"}</ASoftTd>
                        <ASoftTd numeric>{line.amountHt}</ASoftTd><ASoftTd numeric>{line.amountTax}</ASoftTd><ASoftTd numeric>{line.amountTtc}</ASoftTd>
                      </ASoftTr>
                    ))}
                  </tbody>
                </ASoftTable>
              ) : <p className="text-a-fg-muted">Aucune ligne (facture legacy).</p>}
            </AFormSection>
            <AFormSection title="Totaux enregistrés">
              <dl className="grid gap-3 text-[length:var(--a-text-sm)] sm:grid-cols-3">
                {[
                  ["HT", previewInvoice.amountHt],
                  ["TVA", previewInvoice.amountTax],
                  ["FODEC", previewInvoice.amountFodec ?? "0.000"],
                  ["Timbre", previewInvoice.amountTimbre ?? "0.000"],
                  ["TTC", previewInvoice.amountTotal],
                ].map(([label, amount]) => (
                  <div key={label}><dt className="text-a-fg-muted">{label}</dt><dd className="a-mono a-tabular font-medium">{amount} {previewInvoice.currency}</dd></div>
                ))}
              </dl>
            </AFormSection>
          </div>
        )}
      </ADrawer>

      <ADrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Nouvelle facture"
        description="Lignes HT + code TVA catalogue · FODEC/timbre si Prefs VALIDATED"
        className="max-w-xl"
      >
        {form ? (
          <div className="space-y-5">
            <AFormSection title="Client & document">
              <ACombobox
                label="Client"
                valueId={form.customerId}
                displayValue={form.customerLabel}
                onDisplayChange={(text) => {
                  setForm({ ...form, customerLabel: text, customerId: null });
                  scheduleCustomerSearch(text);
                }}
                onSelect={(opt) => {
                  const pref = customerPrefs[opt.id] ?? "DELIVERY_NOTE";
                  setForm({
                    ...form,
                    customerId: opt.id,
                    customerLabel: opt.label,
                    fulfillmentDoc: pref,
                  });
                }}
                onOpen={() => void refreshCustomers(form.customerLabel)}
                options={customerOpts}
                loading={customerLoading}
                placeholder="Code ou raison sociale…"
                emptyText="Aucun client"
              />

              <FulfillmentDocToggle
                value={form.fulfillmentDoc}
                onChange={(fulfillmentDoc) =>
                  setForm({ ...form, fulfillmentDoc })
                }
                hint="Préférence fiche client — change seulement le titre. Même lignes, même compta, mêmes modes."
              />
            </AFormSection>

            <AFormSection title="Échéance / libellé">
              <AField label="Échéance">
                <AInput
                  type="date"
                  value={form.dueDate}
                  onChange={(e) =>
                    setForm({ ...form, dueDate: e.target.value })
                  }
                />
              </AField>

              <AField label="Libellé">
                <AInput
                  value={form.label}
                  onChange={(e) =>
                    setForm({ ...form, label: e.target.value })
                  }
                />
              </AField>
            </AFormSection>

            <AFormSection title="Lignes">
              <div className="flex items-center justify-end">
                <AButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setForm({
                      ...form,
                      lines: [
                        ...form.lines,
                        emptyLine(
                          taxCodes.find((c) => c.code === "TVA19")?.id ??
                            taxCodes[0]?.id ??
                            "",
                        ),
                      ],
                    })
                  }
                >
                  + Ligne
                </AButton>
              </div>
              {form.lines.map((line, idx) => (
                <div
                  key={idx}
                  className="space-y-2 rounded-[var(--a-radius-sm)] bg-a-surface-3/60 p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                      Ligne {idx + 1}
                    </span>
                    {form.lines.length > 1 ? (
                      <AButton
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setForm({
                            ...form,
                            lines: form.lines.filter((_, i) => i !== idx),
                          })
                        }
                      >
                        Retirer
                      </AButton>
                    ) : null}
                  </div>
                  <AInput
                    placeholder="Description"
                    value={line.description}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        lines: form.lines.map((l, i) =>
                          i === idx
                            ? { ...l, description: e.target.value }
                            : l,
                        ),
                      })
                    }
                  />
                  <select
                    className={softSelect}
                    value={line.productId}
                    onChange={(e) =>
                      void applyProductToLine(idx, e.target.value)
                    }
                    aria-label={`Produit ligne ${idx + 1}`}
                  >
                    <option value="">Produit (optionnel)…</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <AInput
                      placeholder="Qté"
                      value={line.qty}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          lines: form.lines.map((l, i) =>
                            i === idx ? { ...l, qty: e.target.value } : l,
                          ),
                        })
                      }
                    />
                    <AInput
                      placeholder="PU HT"
                      value={line.unitPriceHt}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          lines: form.lines.map((l, i) =>
                            i === idx
                              ? { ...l, unitPriceHt: e.target.value }
                              : l,
                          ),
                        })
                      }
                    />
                    <select
                      className={softSelect}
                      value={line.taxCodeId}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          lines: form.lines.map((l, i) =>
                            i === idx
                              ? {
                                  ...l,
                                  taxCodeId: e.target.value,
                                  vatSource: "manual",
                                }
                              : l,
                          ),
                        })
                      }
                    >
                      <option value="">TVA…</option>
                      {taxCodes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {formatRateBps(c.currentRateBps)}
                        </option>
                      ))}
                    </select>
                  </div>
                  {line.vatSource === "stub" ? (
                    <p className="text-[length:var(--a-text-xs)] text-a-warning">
                      Stub TVA19 — à valider avec le comptable (pas
                      FODEC/timbre).
                    </p>
                  ) : line.vatSource === "product" ? (
                    <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                      TVA reprise de la fiche produit.
                    </p>
                  ) : null}
                </div>
              ))}

              <label className="flex items-center gap-2 text-[length:var(--a-text-sm)]">
                <input
                  type="checkbox"
                  checked={form.issue}
                  onChange={(e) =>
                    setForm({ ...form, issue: e.target.checked })
                  }
                />
                Émettre immédiatement (crée la créance AR sur TTC)
              </label>
            </AFormSection>

            {formError ? (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {formError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 pt-2">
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
                disabled={busy}
                onClick={() => void submit()}
              >
                Créer
              </AButton>
            </div>
          </div>
        ) : null}
      </ADrawer>

      <InvoiceWeighDialog
        open={weighInvoiceId !== null}
        invoiceId={weighInvoiceId}
        onOpenChange={(open) => { if (!open) setWeighInvoiceId(null); }}
        onSaved={(updated) => {
          updateInvoiceContext(updated);
          setWeighInvoiceId(null);
        }}
      />
      <DispatchDialog
        open={dispatchTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDispatchTarget(null);
        }}
        target={dispatchTarget}
      />
      <DocumentContextMenu state={menu.state} onClose={menu.close} />
      <DocumentTotalsDialog
        totals={totals}
        onClose={() => setTotals(null)}
      />
      {confirmElement}
    </div>
  );
}

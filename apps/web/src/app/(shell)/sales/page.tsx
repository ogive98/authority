"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BadgeCheck,
  Ban,
  BookCheck,
  Check,
  Clock3,
  Download,
  Eye,
  FileCheck2,
  FileClock,
  Keyboard,
  Lock,
  MoreHorizontal,
  ReceiptText,
  Truck,
  type LucideIcon,
} from "lucide-react";
import {
  ABadge,
  AButton,
  ACombobox,
  ADialog,
  ADrawer,
  AEmptyState,
  AErrorState,
  AFilterBar,
  AForbiddenState,
  AFormSection,
  AInput,
  AListUtilities,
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
} from "@/components/a";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";
import { notifyPrintDemandChanged } from "@/lib/print";
import { DocumentActions } from "@/components/document-actions";
import {
  DocumentContextMenu,
  DocumentTotalsDialog,
  useDocumentContextMenu,
  type DocumentMenuAction,
  type DocumentTotals,
} from "@/components/document-context-menu";
import { FulfillmentDocToggle } from "@/components/fulfillment-doc-toggle";
import {
  fetchWarehouses,
  type InventoryWarehouse,
} from "@/lib/inventory";
import {
  cancelSalesOrder,
  confirmSalesOrder,
  createSalesOrder,
  fetchIntakeSettings,
  fetchSalesDrivers,
  fetchSalesOrders,
  searchCustomers,
  searchProducts,
  type SalesDriver,
  type SalesIntakeSettings,
  type SalesOrder,
  type SalesOrderStatus,
} from "@/lib/sales";
import {
  fetchCustomer,
  fetchCustomers,
  suggestCustomerPrice,
  updateCustomer,
  type Customer,
  type FulfillmentDoc,
} from "@/lib/customers";
import { useStatusLabel } from "@/hooks/use-status-label";
import { cn, matchesFolded } from "@/lib/utils";
import { softChipClass, softSelect } from "@/lib/d294-ui";
import { openInvoicePdf } from "@/lib/finance";
import { ATabs } from "@/components/a/a-tabs";
import { ModuleInsights } from "@/components/analytics/module-insights";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal, formatIntlNumber } from "@/lib/i18n/format";

/** D342 — « En cours » = confirmée ; « Bloquée » = client bloqué, tous statuts. */
type ViewFilter = "" | SalesOrderStatus | "BLOCKED";

const STATUS_FILTERS: { id: "" | ViewFilter; label: string }[] = [
  { id: "", label: "Tout" },
  { id: "CONFIRMED", label: "En cours" },
  { id: "DRAFT", label: "Brouillon" },
  { id: "BLOCKED", label: "Bloquée" },
  { id: "CANCELLED", label: "Annulée" },
];

function orderBadgeTone(
  status: SalesOrderStatus,
): "success" | "warning" | "neutral" {
  if (status === "CONFIRMED") return "success";
  if (status === "CANCELLED") return "warning";
  return "neutral";
}

/** D343 — filtres cumulables sur l'avancement de la commande. */
type StageFilter = "pending" | "treated" | "invoiced" | "accounted";

const STAGE_FILTERS: {
  id: StageFilter;
  label: string;
  icon: LucideIcon;
  title: string;
}[] = [
  {
    id: "pending",
    label: "En attente de finalisation",
    icon: Clock3,
    title: "Confirmée, pas encore facturée",
  },
  {
    id: "treated",
    label: "Traitées",
    icon: Truck,
    title: "Livrée : toutes les lignes sont servies",
  },
  {
    id: "invoiced",
    label: "Facturées",
    icon: ReceiptText,
    title: "Facture émise",
  },
  {
    id: "accounted",
    label: "Comptabilisées",
    icon: BookCheck,
    title: "Écriture comptable passée",
  },
];

const KNOWN_STAGES = new Set<StageFilter>(STAGE_FILTERS.map((s) => s.id));

function parseStages(raw: string | null): StageFilter[] {
  if (!raw) return [];
  const found = new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s): s is StageFilter => KNOWN_STAGES.has(s as StageFilter)),
  );
  return STAGE_FILTERS.filter((s) => found.has(s.id)).map((s) => s.id);
}

const LIFECYCLE_STEPS: { label: string; icon: LucideIcon }[] = [
  { label: "Confirmée", icon: FileCheck2 },
  { label: "Livrée", icon: Truck },
  { label: "Facturée", icon: ReceiptText },
  { label: "Comptabilisée", icon: BookCheck },
];

function lifecycleDone(row: SalesOrder): boolean[] {
  return [
    row.status === "CONFIRMED" ||
      row.fulfilledAt != null ||
      row.invoicedAt != null ||
      row.accountedAt != null,
    row.fulfilledAt != null || row.fulfillmentStatus === "FULL",
    row.invoicedAt != null || row.invoice?.status === "ISSUED",
    row.accountedAt != null,
  ];
}

const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: "/", label: "Rechercher une commande" },
  { keys: "N", label: "Nouvelle commande" },
  { keys: "↑ / ↓", label: "Parcourir les lignes" },
  { keys: "Entrée", label: "Ouvrir la commande" },
  { keys: "Échap", label: "Désélectionner / fermer" },
  { keys: "?", label: "Afficher les raccourcis" },
];

/** D343 — 4 pastilles : Confirmée → Livrée → Facturée → Comptabilisée. */
function LifecycleStepper({ row }: { row: SalesOrder }) {
  if (row.status === "CANCELLED") {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-[length:var(--a-text-xs)] text-a-fg-subtle"
        title="Commande annulée"
      >
        <Ban className="size-3.5" aria-hidden />
        Annulée
      </span>
    );
  }
  const done = lifecycleDone(row);
  const doneLabels = LIFECYCLE_STEPS.filter((_, i) => done[i]).map(
    (step) => step.label,
  );
  return (
    <div
      className="flex items-center gap-1"
      role="group"
      aria-label={
        doneLabels.length > 0
          ? `Étapes terminées : ${doneLabels.join(", ")}`
          : "Aucune étape terminée"
      }
    >
      {LIFECYCLE_STEPS.map((step, i) => {
        const Icon = step.icon;
        return (
          <span key={step.label} className="flex items-center gap-1">
            {i > 0 ? (
              <span
                aria-hidden
                className={cn(
                  "h-px w-2",
                  done[i]
                    ? "bg-a-success/60"
                    : "bg-[color:var(--a-border-subtle)]",
                )}
              />
            ) : null}
            <span
              title={`${step.label}${done[i] ? " — terminé" : " — en attente"}`}
              className={cn(
                "inline-flex size-5 items-center justify-center rounded-full border",
                done[i]
                  ? "border-a-success/40 bg-a-success-soft text-a-success-fg"
                  : "border-[color:var(--a-border-subtle)] bg-a-surface-3 text-a-fg-subtle",
              )}
            >
              <Icon className="size-3" aria-hidden />
              <span className="sr-only">
                {step.label}
                {done[i] ? " : terminée" : " : en attente"}
              </span>
            </span>
          </span>
        );
      })}
    </div>
  );
}

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: SalesOrder[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type LineDraft = {
  key: string;
  productId: string | null;
  productLabel: string;
  qty: string;
  unitPrice: string;
  discountPct: string;
};

type FormState = {
  customerId: string | null;
  customerLabel: string;
  customerVersion: number | null;
  customerLegalName: string;
  fulfillmentDoc: FulfillmentDoc;
  warehouseId: string | null;
  warehouseLabel: string;
  requestedDate: string;
  preferredDriver: string;
  /** D333 — livreur réel (employé) proposé depuis la fiche client / zone. */
  preferredDriverId: string | null;
  notes: string;
  lines: LineDraft[];
};

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function newLine(): LineDraft {
  return {
    key: `l-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    productId: null,
    productLabel: "",
    qty: "1",
    unitPrice: "0",
    discountPct: "0",
  };
}

function lineNetTotal(qty: string, unitPrice: string, discountPct: string): number {
  const q = Number(qty.replace(",", "."));
  const p = Number(unitPrice.replace(",", "."));
  const d = Number(discountPct.replace(",", "."));
  if (!Number.isFinite(q) || !Number.isFinite(p) || !Number.isFinite(d)) return 0;
  return Math.round(q * p * (1 - Math.min(100, Math.max(0, d)) / 100) * 1000) / 1000;
}

function SalesPageInner() {
  const locale = useIntlLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { label: st } = useStatusLabel();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [q, setQ] = useState("");
  const [viewFilter, setViewFilter] = useState<ViewFilter>(() => {
    const s = searchParams.get("status");
    if (
      s === "DRAFT" ||
      s === "CONFIRMED" ||
      s === "CANCELLED" ||
      s === "BLOCKED"
    ) {
      return s;
    }
    return "";
  });
  const [dateFilter, setDateFilter] = useState(todayIsoDate);
  const [allDates, setAllDates] = useState(false);
  const [driverFilter, setDriverFilter] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");
  const menu = useDocumentContextMenu();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [totals, setTotals] = useState<DocumentTotals | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<InventoryWarehouse[]>([]);
  const [settings, setSettings] = useState<SalesIntakeSettings | null>(null);
  const [stageFilters, setStageFilters] = useState<StageFilter[]>(() =>
    parseStages(searchParams.get("stage")),
  );
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const [customerOpts, setCustomerOpts] = useState<AComboboxOption[]>([]);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [drivers, setDrivers] = useState<SalesDriver[]>([]);
  const [warehouseOpts, setWarehouseOpts] = useState<AComboboxOption[]>([]);
  const [productOptsByKey, setProductOptsByKey] = useState<
    Record<string, AComboboxOption[]>
  >({});
  const [productLoadingKey, setProductLoadingKey] = useState<string | null>(
    null,
  );
  const [pendingNew, setPendingNew] = useState(
    () => searchParams.get("new") === "1",
  );

  const qRef = useRef("");
  qRef.current = q;
  const focusedIndexRef = useRef(-1);
  const rowsRef = useRef<Array<HTMLTableRowElement | null>>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const filtersRef = useRef<{
    view: ViewFilter;
    date: string;
    allDates: boolean;
    driverId: string;
    customerId: string;
    stages: StageFilter[];
  }>({
    view: "",
    date: "",
    allDates: false,
    driverId: "",
    customerId: "",
    stages: [],
  });
  filtersRef.current = {
    view: viewFilter,
    date: dateFilter,
    allDates,
    driverId: driverFilter,
    customerId: customerFilter,
    stages: stageFilters,
  };

  const load = useCallback(
    async (
      overrides?: Partial<{
        q: string;
        view: ViewFilter;
        date: string;
        allDates: boolean;
        driverId: string;
        customerId: string;
        stages: StageFilter[];
      }>,
    ) => {
      const f = { ...filtersRef.current, q: qRef.current, ...overrides };
      focusedIndexRef.current = -1;
      setFocusedIndex(-1);
      rowsRef.current = [];
      setState({ kind: "loading" });
      const res = await fetchSalesOrders({
        q: f.q,
        status: f.view && f.view !== "BLOCKED" ? f.view : undefined,
        blocked: f.view === "BLOCKED" || undefined,
        date: f.allDates ? undefined : f.date || undefined,
        driverId: f.driverId || undefined,
        customerId: f.customerId || undefined,
        stages: f.stages,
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
    void load();
    void (async () => {
      const [w, s, d, c] = await Promise.all([
        fetchWarehouses(),
        fetchIntakeSettings(),
        fetchSalesDrivers(),
        fetchCustomers(),
      ]);
      if (w.ok) {
        setWarehouses(w.items);
        setWarehouseOpts(
          w.items.map((wh) => ({
            id: wh.id,
            label: `${wh.code} — ${wh.name}`,
          })),
        );
      }
      if (s.ok) setSettings(s.data);
      if (d.ok) setDrivers(d.items);
      if (c.ok) setCustomers(c.data.items);
    })();
  }, [load]);

  function syncListUrl(patch: {
    view?: ViewFilter;
    stages?: StageFilter[];
  }) {
    const sp = new URLSearchParams(searchParams.toString());
    if (patch.view !== undefined) {
      if (patch.view) sp.set("status", patch.view);
      else sp.delete("status");
    }
    if (patch.stages !== undefined) {
      if (patch.stages.length > 0) sp.set("stage", patch.stages.join(","));
      else sp.delete("stage");
    }
    const qs = sp.toString();
    router.replace(qs ? `/sales?${qs}` : "/sales", { scroll: false });
  }

  useEffect(() => {
    const s = searchParams.get("status");
    const next: ViewFilter =
      s === "DRAFT" ||
      s === "CONFIRMED" ||
      s === "CANCELLED" ||
      s === "BLOCKED"
        ? s
        : "";
    const nextStages = parseStages(searchParams.get("stage"));
    const stagesChanged =
      nextStages.length !== stageFilters.length ||
      nextStages.some((stage, i) => stage !== stageFilters[i]);
    if (next !== viewFilter || stagesChanged) {
      setViewFilter(next);
      setStageFilters(nextStages);
      void load({ view: next, stages: nextStages });
    }
    // sync from URL only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  function applyStages(next: StageFilter[]) {
    const canonical = STAGE_FILTERS.filter((s) => next.includes(s.id)).map(
      (s) => s.id,
    );
    setStageFilters(canonical);
    syncListUrl({ stages: canonical });
    void load({ stages: canonical });
  }

  function toggleStage(id: StageFilter) {
    applyStages(
      stageFilters.includes(id)
        ? stageFilters.filter((s) => s !== id)
        : [...stageFilters, id],
    );
  }

  const customerReqSeq = useRef(0);
  const refreshCustomers = useCallback((qText: string) => {
    const seq = ++customerReqSeq.current;
    setCustomerLoading(true);
    void searchCustomers(qText).then((res) => {
      if (seq !== customerReqSeq.current) return; // stale response
      setCustomerLoading(false);
      if (!res.ok) {
        setCustomerOpts([]);
        return;
      }
      setCustomerOpts(
        res.items.map((c) => ({
          id: c.id,
          label: c.nickname
            ? `${c.nickname} · ${c.code}`
            : `${c.code} — ${c.legalName}`,
          hint: c.nickname ? c.legalName : undefined,
        })),
      );
    });
  }, []);

  const customerLabel = form?.customerLabel ?? "";
  const hasForm = form != null;
  useEffect(() => {
    if (!hasForm) return;
    const qCust = customerLabel.trim();
    const t = window.setTimeout(() => refreshCustomers(qCust), 150);
    return () => window.clearTimeout(t);
  }, [customerLabel, hasForm, refreshCustomers]);

  const productReqSeq = useRef<Record<string, number>>({});
  function searchProductForLine(lineKey: string, text: string) {
    const seq = (productReqSeq.current[lineKey] ?? 0) + 1;
    productReqSeq.current[lineKey] = seq;
    setProductLoadingKey(lineKey);
    void searchProducts(text).then((res) => {
      if (productReqSeq.current[lineKey] !== seq) return; // stale response
      setProductLoadingKey((k) => (k === lineKey ? null : k));
      if (!res.ok) {
        setProductOptsByKey((m) => ({ ...m, [lineKey]: [] }));
        return;
      }
      setProductOptsByKey((m) => ({
        ...m,
        [lineKey]: res.items.map((p) => ({
          id: p.id,
          label: `${p.sku} — ${p.name}`,
          hint: p.status,
        })),
      }));
    });
  }

  const openCreate = useCallback(
    (preselectedCustomerId?: string) => {
      setFormError(null);
      const wh = warehouses[0];
      setForm({
        customerId: preselectedCustomerId ?? null,
        customerLabel: "",
        customerVersion: null,
        customerLegalName: "",
        fulfillmentDoc: "DELIVERY_NOTE",
        warehouseId: wh?.id ?? null,
        warehouseLabel: wh ? `${wh.code} — ${wh.name}` : "",
        requestedDate: todayIsoDate(),
        preferredDriver: "",
        preferredDriverId: null,
        notes: "",
        lines: [newLine()],
      });
      if (preselectedCustomerId) {
        void fetchCustomer(preselectedCustomerId).then((detail) => {
          if (!detail.ok) return;
          const d = detail.data;
          setForm((prev) => {
            if (!prev || prev.customerId !== preselectedCustomerId) return prev;
            return {
              ...prev,
              customerLabel: d.nickname
                ? `${d.nickname} · ${d.code}`
                : `${d.code} — ${d.legalName}`,
              customerLegalName: d.legalName,
              customerVersion: d.version,
              fulfillmentDoc: d.fulfillmentDoc ?? "DELIVERY_NOTE",
              preferredDriverId: d.habitualDriverId ?? null,
              preferredDriver: d.habitualDriverName ?? "",
            };
          });
        });
      }
      setCustomerOpts([]);
      setProductOptsByKey({});
      setDrawerOpen(true);
      refreshCustomers("");
    },
    [warehouses, refreshCustomers],
  );

  useEffect(() => {
    if (!pendingNew) return;
    const preselected = searchParams.get("customerId");
    openCreate(preselected ?? undefined);
    const productId = searchParams.get("productId");
    if (productId) {
      const rawQty = searchParams.get("quantity") ?? "";
      const rawAmount = searchParams.get("amount") ?? "";
      const qty = Number(rawQty) > 0 ? rawQty : "1";
      const unitPrice =
        rawAmount && Number(rawAmount) >= 0
          ? String(Number((Number(rawAmount) / Number(qty)).toFixed(3)))
          : "0";
      const productLabel =
        searchParams.get("productName") ?? "Article présélectionné";
      setForm((prev) =>
        prev
          ? {
              ...prev,
              lines: [
                {
                  key: `l-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  productId,
                  productLabel,
                  qty,
                  unitPrice,
                  discountPct: "0",
                },
              ],
            }
          : prev,
      );
    }
    setPendingNew(false);
    router.replace("/sales", { scroll: false });
  }, [pendingNew, openCreate, router, searchParams]);

  async function submitCreate(confirmAfter: boolean) {
    if (!form) return;
    if (!form.customerId) {
      setFormError("Sélectionnez un client (saisie + proposition).");
      return;
    }
    if (!form.warehouseId) {
      setFormError("Entrepôt requis.");
      return;
    }
    if (settings?.requireRequestedDate && !form.requestedDate) {
      setFormError("Date demandée requise (paramètre société).");
      return;
    }
    const lines = [];
    for (const line of form.lines) {
      if (!line.productId) {
        setFormError("Chaque ligne doit avoir un produit sélectionné.");
        return;
      }
      const qty = Number(line.qty.replace(",", "."));
      const unitPrice = Number(line.unitPrice.replace(",", "."));
      const discountPct = Number(line.discountPct.replace(",", ".") || "0");
      if (!Number.isFinite(qty) || qty <= 0) {
        setFormError("Quantité invalide sur une ligne.");
        return;
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        setFormError("Prix invalide sur une ligne.");
        return;
      }
      if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
        setFormError("Remise % invalide (0–100) sur une ligne.");
        return;
      }
      lines.push({
        productId: line.productId,
        qty,
        unitPrice,
        discountPct: discountPct || undefined,
      });
    }
    if (lines.length === 0) {
      setFormError("Ajoutez au moins une ligne article.");
      return;
    }

    setBusy(true);
    setFormError(null);
    const res = await createSalesOrder({
      customerId: form.customerId,
      warehouseId: form.warehouseId,
      requestedDate: form.requestedDate || todayIsoDate(),
      preferredDriver: form.preferredDriver.trim() || undefined,
      preferredDriverId: form.preferredDriverId ?? undefined,
      notes: form.notes.trim() || undefined,
      lines,
      confirmAfter,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawerOpen(false);
    if (confirmAfter) notifyPrintDemandChanged();
    await load();
    router.push(`/sales/${res.data.id}`);
  }

  async function onConfirm(row: SalesOrder) {
    const res = await confirmSalesOrder(row.id);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setActionError(null);
    setActionNotice(
      `Commande ${row.number} confirmée — les étiquettes sont prêtes à imprimer.`,
    );
    notifyPrintDemandChanged();
    await load();
  }

  async function onCancel(row: SalesOrder) {
    const res = await cancelSalesOrder(row.id);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setActionError(null);
    await load();
  }

  async function onDownloadInvoice(row: SalesOrder) {
    if (!row.invoice) return;
    const res = await openInvoicePdf(row.invoice.id);
    if (!res.ok) setActionError(res.message);
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openOrderTotals() {
    if (state.kind !== "ok") return;
    const rows = state.items.filter((o) => selectedIds.has(o.id));
    if (rows.length === 0) return;
    const byCurrency = new Map<string, number>();
    const byStatus = new Map<string, number>();
    for (const o of rows) {
      const amount = Number.parseFloat(o.amountTotal);
      byCurrency.set(
        o.currency,
        (byCurrency.get(o.currency) ?? 0) +
          (Number.isFinite(amount) ? amount : 0),
      );
      byStatus.set(o.status, (byStatus.get(o.status) ?? 0) + 1);
    }
    const fmt = (v: number) =>
      formatIntlNumber(v, locale, {
        minimumFractionDigits: 3,
        maximumFractionDigits: 3,
      });
    setTotals({
      title: `Totaux — ${rows.length} commande(s) sélectionnée(s)`,
      subtitle:
        rows.length === 1
          ? `${rows[0].number} · ${rows[0].customerName ?? rows[0].customerCode ?? ""}`
          : undefined,
      sections: [
        {
          label: "Commandes",
          rows: [
            { label: "Sélectionnées", value: String(rows.length) },
            ...[...byStatus.entries()].map(([status, count]) => ({
              label: st(status as SalesOrderStatus),
              value: String(count),
            })),
          ],
        },
        {
          label: "Montants",
          rows: [...byCurrency.entries()].map(([currency, total]) => ({
            label: currency,
            value: fmt(total),
            emphasis: true,
          })),
        },
      ],
      note: "Montants TTC enregistrés sur les commandes.",
    });
  }

  function salesMenuActions(row: SalesOrder): DocumentMenuAction[] {
    return [
      {
        id: "open",
        label: "Ouvrir la commande",
        hint: row.number,
        icon: <Eye />,
        onSelect: () => router.push(`/sales/${row.id}`),
      },
      {
        id: "prep",
        label: "Feuille de préparation",
        hint: "Livraison › Préparation",
        icon: <Truck />,
        href: "/delivery/preparation",
        separatorBefore: true,
      },
      ...(row.status === "DRAFT"
        ? [
            {
              id: "confirm",
              label: "Confirmer la commande",
              icon: <Check />,
              onSelect: () => void onConfirm(row),
            } satisfies DocumentMenuAction,
          ]
        : []),
      ...(row.invoice
        ? [
            {
              id: "invoice",
              label: "Facture — aperçu / impression",
              hint: row.invoice.number,
              icon: <ReceiptText />,
              onSelect: () => void onDownloadInvoice(row),
            } satisfies DocumentMenuAction,
          ]
        : []),
      {
        id: "select",
        label: selectedIds.has(row.id)
          ? "Retirer de la sélection"
          : "Sélectionner pour les totaux",
        icon: <BookCheck />,
        onSelect: () => toggleSelected(row.id),
        separatorBefore: true,
      },
      {
        id: "totals",
        label: "Total de la sélection",
        icon: <ReceiptText />,
        disabled: selectedIds.size === 0,
        onSelect: openOrderTotals,
      },
      ...(row.status !== "CANCELLED"
        ? [
            {
              id: "cancel",
              label: "Annuler la commande",
              icon: <Ban />,
              danger: true,
              separatorBefore: true,
              onSelect: () => void onCancel(row),
            } satisfies DocumentMenuAction,
          ]
        : []),
    ];
  }

  function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName.toLowerCase();
    return (
      tag === "input" ||
      tag === "textarea" ||
      tag === "select" ||
      target.isContentEditable
    );
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (drawerOpen || shortcutsOpen) return;
      const typing = isTypingTarget(e.target);
      if (e.key === "?" && !typing) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (e.key === "Escape") {
        if (focusedIndexRef.current >= 0) {
          focusedIndexRef.current = -1;
          setFocusedIndex(-1);
          if (e.target instanceof HTMLElement) e.target.blur();
        }
        return;
      }
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (
        (e.key === "n" || e.key === "N") &&
        !typing &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault();
        openCreate();
        return;
      }
      if (typing) return;
      if (state.kind !== "ok" || state.items.length === 0) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const current = focusedIndexRef.current;
        const base =
          current < 0
            ? delta > 0
              ? 0
              : state.items.length - 1
            : current + delta;
        const next = Math.max(0, Math.min(state.items.length - 1, base));
        focusedIndexRef.current = next;
        setFocusedIndex(next);
        rowsRef.current[next]?.focus();
        return;
      }
      if (e.key === "Enter" && focusedIndexRef.current >= 0) {
        const row = state.items[focusedIndexRef.current];
        if (!row) return;
        e.preventDefault();
        router.push(`/sales/${row.id}`);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, shortcutsOpen, state, openCreate, router]);

  const workflowHint = settings
    ? [
        "Crédit (Prefs)",
        "Prix",
        settings.reserveOnConfirm ? "Stock → réserve" : "Stock (réserve off)",
        "Confirmé + events",
      ].join(" → ")
    : "Crédit → prix → stock → réserve → confirm";

  const recordCount = state.kind === "ok" ? state.items.length : null;

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        breadcrumb={
          <Link href="/" className="hover:text-a-fg">
            Ventes
          </Link>
        }
        title="Commandes"
        description={erpListDescription(
          recordCount,
          workflowHint,
        )}
        primary={
          <AButton type="button" size="sm" onClick={() => openCreate()}>
            {LAYOUT_ACTIONS.newOrder}
          </AButton>
        }
        more={
          <>
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Raccourcis clavier"
              title="Raccourcis clavier (?)"
              onClick={() => setShortcutsOpen(true)}
            >
              <Keyboard className="size-4" aria-hidden />
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => router.push("/sales/cycle")}
            >
              <Truck className="size-4" aria-hidden />
              Cycle de vente
            </AButton>
            {state.kind === "ok" ? (
              <DocumentActions
                filename="commandes"
                rows={state.items.map((o) => ({
                  numero: o.number,
                  client: o.customerName ?? o.customerCode ?? "",
                  statut: o.status,
                  livraison: o.fulfillmentStatus ?? "",
                  dateDemandee: o.requestedDate ?? "",
                  livreur: o.preferredDriverName ?? o.preferredDriver ?? "",
                  facture: o.invoice
                    ? `${o.invoice.number} (${o.invoice.status})`
                    : "Non facturée",
                  clientBloque: o.customerBlocked ? "Oui" : "",
                  total: o.amountTotal,
                  devise: o.currency,
                }))}
                message={{
                  title: "Commandes AUTHORITY",
                  lines: state.items.slice(0, 20).map(
                    (o) =>
                      `${o.number} · ${o.customerName ?? o.customerCode ?? "—"} · ${o.amountTotal} ${o.currency} · ${o.status}`,
                  ),
                }}
                link={
                  typeof window !== "undefined"
                    ? window.location.href
                    : undefined
                }
              />
            ) : null}
          </>
        }
      />
      <APageBody>
        <ModuleInsights module="sales" className="mb-4" />
        <AFilterBar
          search={
            <AInput
              id="so-q"
              ref={searchInputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher commandes, clients, références…  ( / )"
              aria-label="Recherche"
              onKeyDown={(e) => {
                if (e.key === "Enter") void load();
              }}
            />
          }
          filters={
            <ATabs
              ariaLabel="Filtrer par statut"
              value={viewFilter || "all"}
              onValueChange={(id) => {
                const next = (id === "all" ? "" : id) as ViewFilter;
                setViewFilter(next);
                syncListUrl({ view: next });
                void load({ view: next });
              }}
              items={STATUS_FILTERS.map((chip) => ({
                id: chip.id || "all",
                label: chip.label,
              }))}
            />
          }
          utilities={
            <AListUtilities
              onFilter={() => void load()}
            />
          }
        />

        {/* D343 — avancement : puces cumulables (ET logique côté API). */}
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filtrer par avancement"
        >
          <span className="text-[length:var(--a-text-xs)] font-medium uppercase tracking-[0.06em] text-a-fg-subtle">
            Avancement
          </span>
          {STAGE_FILTERS.map((chip) => {
            const active = stageFilters.includes(chip.id);
            const Icon = chip.icon;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                title={chip.title}
                onClick={() => toggleStage(chip.id)}
                className={cn(
                  softChipClass(active),
                  "inline-flex items-center gap-1.5",
                )}
              >
                <Icon className="size-3.5" aria-hidden />
                {chip.label}
              </button>
            );
          })}
          {stageFilters.length > 0 ? (
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => applyStages([])}
            >
              Réinitialiser
            </AButton>
          ) : null}
        </div>

        {selectedIds.size > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 px-3 py-2">
            <p className="text-[length:var(--a-text-sm)] text-a-fg">
              <span className="font-medium">{selectedIds.size}</span>{" "}
              commande{selectedIds.size > 1 ? "s" : ""} sélectionnée
              {selectedIds.size > 1 ? "s" : ""}
            </p>
            <div className="flex items-center gap-1">
              <AButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={openOrderTotals}
              >
                Voir les totaux
              </AButton>
              <AButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSelectedIds(new Set())}
              >
                Effacer
              </AButton>
            </div>
          </div>
        ) : null}

        {actionError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-[var(--a-radius-sm)] bg-a-surface-3/80 px-3 py-2 text-[length:var(--a-text-sm)] text-[color:var(--a-danger)]"
          >
            <span>{actionError}</span>
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setActionError(null)}
            >
              Fermer
            </AButton>
          </div>
        ) : null}

        {actionNotice ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--a-radius-sm)] bg-[var(--a-title-blue-soft)] px-3 py-2 text-[length:var(--a-text-sm)] text-[color:var(--a-title-blue)]"
          >
            <span>{actionNotice}</span>
            <span className="inline-flex items-center gap-2">
              <Link
                href="/labels?tab=print"
                className="inline-flex items-center gap-1 rounded-[var(--a-radius-pill)] border border-[color:var(--a-border-subtle)] bg-a-surface-2 px-2.5 py-1 font-medium text-a-fg transition-colors hover:bg-a-surface-3"
              >
                Imprimer les étiquettes
              </Link>
              <AButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setActionNotice(null)}
              >
                Fermer
              </AButton>
            </span>
          </div>
        ) : null}

        {/* D342 — commandes du jour, filtrées par date demandée, livreur et client. */}
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label className="a-field-label" htmlFor="so-date">
              Date demandée
            </label>
            <AInput
              id="so-date"
              type="date"
              className="w-40"
              value={dateFilter}
              disabled={allDates}
              onChange={(e) => {
                setDateFilter(e.target.value);
                void load({ date: e.target.value, allDates: false });
              }}
            />
          </div>
          <div className="space-y-1">
            <label className="a-field-label" htmlFor="so-driver">
              Livreur
            </label>
            <select
              id="so-driver"
              className={softSelect}
              value={driverFilter}
              onChange={(e) => {
                setDriverFilter(e.target.value);
                void load({ driverId: e.target.value });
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
          <div className="space-y-1">
            <label className="a-field-label" htmlFor="so-client">
              Client
            </label>
            <select
              id="so-client"
              className={softSelect}
              value={customerFilter}
              onChange={(e) => {
                setCustomerFilter(e.target.value);
                void load({ customerId: e.target.value });
              }}
            >
              <option value="">Tous les clients</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.legalName}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 pb-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
            <input
              type="checkbox"
              checked={allDates}
              onChange={(e) => {
                setAllDates(e.target.checked);
                void load({ allDates: e.target.checked });
              }}
            />
            Toutes les dates
          </label>
        </div>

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
            onRetry={() => void load()}
          />
        ) : null}

        {state.kind === "ok" && state.items.length === 0 ? (
          <AEmptyState
            title="Aucune commande"
            description="Saisissez le surnom ou le code client, ajoutez plusieurs articles, puis confirmez."
            actionLabel={LAYOUT_ACTIONS.newOrder}
            onAction={openCreate}
          />
        ) : null}

        {state.kind === "ok" && state.items.length > 0 ? (
          <ASoftTable className="min-w-[64rem]">
            <ASoftThead>
              <ASoftTr>
                <ASoftTh>Commande</ASoftTh>
                <ASoftTh>Client</ASoftTh>
                <ASoftTh>Date demandée</ASoftTh>
                <ASoftTh>Livreur</ASoftTh>
                <ASoftTh>Statut</ASoftTh>
                <ASoftTh>Facture</ASoftTh>
                <ASoftTh numeric>Montant</ASoftTh>
                <ASoftTh>Avancement</ASoftTh>
                <ASoftTh>Actions</ASoftTh>
              </ASoftTr>
            </ASoftThead>
            <tbody>
              {state.items.map((row, idx) => (
                <ASoftTr
                  key={row.id}
                  ref={(el) => {
                    rowsRef.current[idx] = el;
                  }}
                  tabIndex={-1}
                  aria-selected={focusedIndex === idx}
                  className={cn(
                    focusedIndex === idx ? "bg-a-surface-3/70" : undefined,
                    selectedIds.has(row.id) && "bg-a-accent/10",
                  )}
                  onClick={() => {
                    if (menu.consumeSuppressedClick()) return;
                    router.push(`/sales/${row.id}`);
                  }}
                  onContextMenu={(e) =>
                    menu.openFromEvent(e, salesMenuActions(row), {
                      title: `Commande ${row.number}`,
                      subtitle:
                        row.customerName ?? row.customerCode ?? undefined,
                    })
                  }
                  onKeyDown={(e) =>
                    menu.openFromKeyboard(e, salesMenuActions(row), {
                      title: `Commande ${row.number}`,
                      subtitle:
                        row.customerName ?? row.customerCode ?? undefined,
                    })
                  }
                  onTouchStart={(e) =>
                    menu.longPressStart(e, salesMenuActions(row), {
                      title: `Commande ${row.number}`,
                      subtitle:
                        row.customerName ?? row.customerCode ?? undefined,
                    })
                  }
                  onTouchMove={menu.longPressMove}
                  onTouchEnd={menu.longPressCancel}
                  onFocus={() => {
                    focusedIndexRef.current = idx;
                    setFocusedIndex(idx);
                  }}
                >
                  <ASoftTd>
                    <Link
                      href={`/sales/${row.id}`}
                      className="a-mono font-medium text-a-accent hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {row.number}
                    </Link>
                  </ASoftTd>
                  <ASoftTd>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>
                        {row.customerName ?? row.customerCode ?? "—"}
                      </span>
                      {row.customerBlocked ? (
                        <ABadge tone="danger">
                          <Lock className="size-3" aria-hidden />
                          Bloqué
                        </ABadge>
                      ) : null}
                    </div>
                  </ASoftTd>
                  <ASoftTd className="a-mono text-a-fg-muted">
                    {row.requestedDate
                      ? row.requestedDate.slice(0, 10)
                      : row.createdAt.slice(0, 10)}
                  </ASoftTd>
                  <ASoftTd>
                    <span className="inline-flex items-center gap-1.5 text-[length:var(--a-text-sm)] text-a-fg-muted">
                      <Truck className="size-3.5" aria-hidden />
                      {row.preferredDriverName ??
                        row.preferredDriver ??
                        "—"}
                    </span>
                  </ASoftTd>
                  <ASoftTd>
                    <div className="flex flex-wrap items-center gap-1">
                      <ABadge tone={orderBadgeTone(row.status)}>
                        {st(row.status)}
                      </ABadge>
                      {row.stockShortage ? (
                        <ABadge tone="warning">Rupture stock</ABadge>
                      ) : null}
                    </div>
                  </ASoftTd>
                  <ASoftTd>
                    {row.invoice ? (
                      <Link
                        href={`/finance/invoices/${row.invoice.id}`}
                        onClick={(e) => e.stopPropagation()}
                        title={
                          row.invoice.status === "ISSUED"
                            ? "Facture émise"
                            : "Facture brouillon"
                        }
                        aria-label={`Facture ${row.invoice.number}`}
                        className="inline-flex items-center gap-1.5 a-mono text-[length:var(--a-text-sm)] hover:underline"
                      >
                        {row.invoice.status === "ISSUED" ? (
                          <BadgeCheck
                            className="size-4 text-a-success"
                            aria-hidden
                          />
                        ) : (
                          <FileClock
                            className="size-4 text-a-warning"
                            aria-hidden
                          />
                        )}
                        {row.invoice.number}
                      </Link>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1.5 text-[length:var(--a-text-sm)] text-a-fg-subtle"
                        title="Aucune facture liée — la confirmation crée un brouillon"
                      >
                        <ReceiptText className="size-4" aria-hidden />
                        Non facturée
                      </span>
                    )}
                  </ASoftTd>
                  <ASoftTd numeric className="a-mono a-tabular">
                    {row.amountTotal}{" "}
                    <span className="text-a-fg-subtle">{row.currency}</span>
                  </ASoftTd>
                  <ASoftTd>
                    <LifecycleStepper row={row} />
                  </ASoftTd>
                  <ASoftTd>
                    <div
                      className="flex items-center gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <AButton
                        type="button"
                        size="sm"
                        variant="ghost"
                        title="Ouvrir la commande"
                        aria-label={`Ouvrir ${row.number}`}
                        onClick={() => router.push(`/sales/${row.id}`)}
                      >
                        <Eye className="size-4" aria-hidden />
                      </AButton>
                      {row.status === "DRAFT" ? (
                        <AButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          title="Confirmer"
                          aria-label={`Confirmer ${row.number}`}
                          onClick={() => void onConfirm(row)}
                        >
                          <Check className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      {row.invoice?.status === "ISSUED" ? (
                        <AButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          title={`Télécharger la facture ${row.invoice.number}`}
                          aria-label={`Télécharger la facture ${row.invoice.number}`}
                          onClick={() => void onDownloadInvoice(row)}
                        >
                          <Download className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      {row.status !== "CANCELLED" ? (
                        <AButton
                          type="button"
                          size="sm"
                          variant="danger"
                          title="Annuler"
                          aria-label={`Annuler ${row.number}`}
                          onClick={() => void onCancel(row)}
                        >
                          <Ban className="size-4" aria-hidden />
                        </AButton>
                      ) : null}
                      <AButton
                        type="button"
                        size="sm"
                        variant="ghost"
                        title="Plus d'actions (clic droit)"
                        aria-label={`Plus d'actions pour ${row.number}`}
                        aria-haspopup="menu"
                        onClick={(e) => {
                          const rect =
                            e.currentTarget.getBoundingClientRect();
                          menu.openAt(
                            rect.left,
                            rect.bottom + 4,
                            salesMenuActions(row),
                            {
                              title: `Commande ${row.number}`,
                              subtitle:
                                row.customerName ??
                                row.customerCode ??
                                undefined,
                            },
                          );
                        }}
                      >
                        <MoreHorizontal className="size-4" aria-hidden />
                      </AButton>
                    </div>
                  </ASoftTd>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
        ) : null}
      </APageBody>

      <ADialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        title="Raccourcis clavier"
        description="Liste des commandes"
        size="sm"
      >
        <ul className="space-y-1.5">
          {SHORTCUTS.map((shortcut) => (
            <li
              key={shortcut.keys}
              className="flex items-center justify-between gap-3 text-[length:var(--a-text-sm)]"
            >
              <span className="text-a-fg-muted">{shortcut.label}</span>
              <kbd className="a-mono rounded-[var(--a-radius-sm)] border border-[color:var(--a-border-subtle)] bg-a-surface-3 px-2 py-0.5 text-[11px] text-a-fg">
                {shortcut.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </ADialog>

      <ADrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Prise de commande"
        description="Autocomplete client (surnom) · multi-articles · workflow confirm"
        className="max-w-xl"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <AButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setDrawerOpen(false)}
            >
              Fermer
            </AButton>
            <AButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy || !form}
              onClick={() => void submitCreate(false)}
            >
              {busy ? "…" : "Brouillon"}
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy || !form}
              onClick={() => void submitCreate(true)}
            >
              {busy ? "…" : "Enregistrer et confirmer"}
            </AButton>
          </div>
        }
      >
        {form ? (
          <div className="space-y-5">
            <p className="rounded-[var(--a-radius-sm)] bg-a-surface-3/80 px-3 py-2 text-[12px] text-a-fg-muted">
              Workflow auto à la confirmation : {workflowHint}
              {settings?.autoConfirmOnCreate
                ? " · auto_confirm_on_create=ON"
                : ""}
            </p>

            <AFormSection title="Client & document">
            <ACombobox
              label="Client (surnom, code ou raison sociale)"
              valueId={form.customerId}
              displayValue={form.customerLabel}
              onDisplayChange={(text) =>
                setForm({
                  ...form,
                  customerLabel: text,
                  customerId: null,
                  customerVersion: null,
                  customerLegalName: "",
                  fulfillmentDoc: "DELIVERY_NOTE",
                  preferredDriver: "",
                  preferredDriverId: null,
                })
              }
              onSelect={(opt) => {
                setForm({
                  ...form,
                  customerId: opt.id,
                  customerLabel: opt.label,
                  customerVersion: null,
                  customerLegalName: opt.label,
                  fulfillmentDoc: "DELIVERY_NOTE",
                  preferredDriver: "",
                  preferredDriverId: null,
                });
                void fetchCustomer(opt.id).then((detail) => {
                  if (!detail.ok) return;
                  const d = detail.data;
                  setForm((prev) => {
                    if (!prev || prev.customerId !== opt.id) return prev;
                    // D333 — proposition : livreur habituel de la fiche, sinon
                    // employé actif affecté à la zone du client.
                    const proposed =
                      (d.habitualDriverId
                        ? drivers.find((dr) => dr.id === d.habitualDriverId)
                        : undefined) ??
                      (d.zoneId
                        ? drivers.find((dr) => dr.deliveryZoneId === d.zoneId)
                        : undefined);
                    return {
                      ...prev,
                      customerVersion: d.version,
                      customerLegalName: d.legalName,
                      fulfillmentDoc:
                        d.fulfillmentDoc ?? "DELIVERY_NOTE",
                      preferredDriverId: proposed?.id ?? null,
                      preferredDriver: proposed?.displayName ?? "",
                    };
                  });
                });
              }}
              onOpen={() => refreshCustomers(form.customerLabel.trim())}
              options={customerOpts}
              loading={customerLoading}
              placeholder="Ex. Atlas, C-001…"
              emptyText="Aucun client — créez-en un ou affinez la saisie"
            />

            {form.customerId ? (
              <FulfillmentDocToggle
                value={form.fulfillmentDoc}
                onChange={(fulfillmentDoc) => {
                  setForm({ ...form, fulfillmentDoc });
                  if (
                    form.customerId &&
                    form.customerVersion != null &&
                    form.customerLegalName
                  ) {
                    void updateCustomer(form.customerId, {
                      legalName: form.customerLegalName,
                      fulfillmentDoc,
                      version: form.customerVersion,
                    }).then((res) => {
                      if (!res.ok) {
                        setFormError(res.message);
                        return;
                      }
                      setForm((prev) =>
                        prev && prev.customerId === form.customerId
                          ? {
                              ...prev,
                              fulfillmentDoc:
                                res.data.fulfillmentDoc ?? fulfillmentDoc,
                              customerVersion: res.data.version,
                            }
                          : prev,
                      );
                    });
                  }
                }}
                hint="Préférence client (BL ou facture) — enregistrée sur la fiche, utilisée à la facturation."
              />
            ) : null}
            </AFormSection>

            <AFormSection title="Expédition">
            <ACombobox
              label="Entrepôt (réserve stock)"
              valueId={form.warehouseId}
              displayValue={form.warehouseLabel}
              onDisplayChange={(text) => {
                setForm({
                  ...form,
                  warehouseLabel: text,
                  warehouseId: null,
                });
                const q = text.trim();
                setWarehouseOpts(
                  warehouses
                    .filter((w) => matchesFolded(q, w.code, w.name))
                    .map((w) => ({
                      id: w.id,
                      label: `${w.code} — ${w.name}`,
                    })),
                );
              }}
              onSelect={(opt) =>
                setForm({
                  ...form,
                  warehouseId: opt.id,
                  warehouseLabel: opt.label,
                })
              }
              onOpen={() =>
                setWarehouseOpts(
                  warehouses.map((w) => ({
                    id: w.id,
                    label: `${w.code} — ${w.name}`,
                  })),
                )
              }
              options={warehouseOpts}
              placeholder="MAIN…"
              emptyText="Aucun entrepôt"
            />

            <div className="space-y-1">
              <label className="a-field-label">
                Date demandée
                {settings?.requireRequestedDate ? (
                  <span className="text-a-accent" aria-hidden>
                    *
                  </span>
                ) : null}
              </label>
              <AInput
                type="date"
                value={form.requestedDate}
                onChange={(e) =>
                  setForm({ ...form, requestedDate: e.target.value })
                }
              />
            </div>

            <div className="space-y-1">
              <ACombobox
                label="Livreur (proposé automatiquement — modifiable)"
                valueId={form.preferredDriverId}
                displayValue={form.preferredDriver}
                onDisplayChange={(text) => {
                  setForm({
                    ...form,
                    preferredDriver: text,
                    preferredDriverId: null,
                  });
                }}
                onSelect={(opt) =>
                  setForm({
                    ...form,
                    preferredDriverId: opt.id,
                    preferredDriver: opt.label,
                  })
                }
                options={drivers
                  .filter((d) => matchesFolded(form.preferredDriver.trim(), d.displayName))
                  .map((d) => ({
                    id: d.id,
                    label: d.displayName,
                    hint: d.deliveryZoneName
                      ? `Zone ${d.deliveryZoneName}`
                      : undefined,
                  }))}
                placeholder="Nom du livreur…"
                emptyText="Aucun livreur — le nom saisi reste accepté (texte libre)"
              />
              <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                Proposé depuis la fiche client (livreur habituel) ou la zone de
                tournée. Modifiable : une saisie libre sans proposition reste
                acceptée.
              </p>
            </div>
            </AFormSection>

            <AFormSection
              title="Articles"
              description="Multi-lignes · prix client suggéré si tarif fiche"
            >
              <div className="flex items-center justify-end">
                <AButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setForm({ ...form, lines: [...form.lines, newLine()] })
                  }
                >
                  + Ligne
                </AButton>
              </div>

              {form.lines.map((line, idx) => (
                <div
                  key={line.key}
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
                            lines: form.lines.filter((l) => l.key !== line.key),
                          })
                        }
                      >
                        Retirer
                      </AButton>
                    ) : null}
                  </div>
                  <ACombobox
                    label="Produit"
                    valueId={line.productId}
                    displayValue={line.productLabel}
                    onDisplayChange={(text) => {
                      setForm({
                        ...form,
                        lines: form.lines.map((l) =>
                          l.key === line.key
                            ? { ...l, productLabel: text, productId: null }
                            : l,
                        ),
                      });
                      searchProductForLine(line.key, text);
                    }}
                    onSelect={(opt) => {
                      const customerId = form.customerId;
                      setForm({
                        ...form,
                        lines: form.lines.map((l) =>
                          l.key === line.key
                            ? {
                                ...l,
                                productId: opt.id,
                                productLabel: opt.label,
                              }
                            : l,
                        ),
                      });
                      if (customerId) {
                        void suggestCustomerPrice(customerId, opt.id).then(
                          (res) => {
                            if (!res.ok || !res.data.unitPrice) return;
                            const price = res.data.unitPrice;
                            setForm((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    lines: prev.lines.map((l) =>
                                      l.key === line.key
                                        ? { ...l, unitPrice: price }
                                        : l,
                                    ),
                                  }
                                : prev,
                            );
                          },
                        );
                      }
                    }}
                    onOpen={() =>
                      searchProductForLine(line.key, line.productLabel)
                    }
                    options={productOptsByKey[line.key] ?? []}
                    loading={productLoadingKey === line.key}
                    placeholder="SKU ou nom…"
                    emptyText="Aucun produit — activez un article dans Catalogue"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="a-field-label">Qté</label>
                      <AInput
                        value={line.qty}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            lines: form.lines.map((l) =>
                              l.key === line.key
                                ? { ...l, qty: e.target.value }
                                : l,
                            ),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="a-field-label">Prix u.</label>
                      <AInput
                        value={line.unitPrice}
                        disabled={settings?.allowManualPrice === false}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            lines: form.lines.map((l) =>
                              l.key === line.key
                                ? { ...l, unitPrice: e.target.value }
                                : l,
                            ),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="a-field-label">Remise %</label>
                      <AInput
                        value={line.discountPct}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            lines: form.lines.map((l) =>
                              l.key === line.key
                                ? { ...l, discountPct: e.target.value }
                                : l,
                            ),
                          })
                        }
                      />
                    </div>
                  </div>
                  <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                    Net ligne :{" "}
                    {formatIntlDecimal(lineNetTotal(line.qty, line.unitPrice, line.discountPct), locale)}
                  </p>
                </div>
              ))}
            </AFormSection>

            <AFormSection title="Notes">
              <AInput
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </AFormSection>

            {formError ? (
              <p className="text-[length:var(--a-text-sm)] text-[color:var(--a-danger)]">
                {formError}
              </p>
            ) : null}
          </div>
        ) : null}
      </ADrawer>

      <DocumentContextMenu state={menu.state} onClose={menu.close} />
      <DocumentTotalsDialog totals={totals} onClose={() => setTotals(null)} />
    </div>
  );
}

export default function SalesPage() {
  return (
    <Suspense
      fallback={
        <APageBody>
          <ASkeleton className="h-10 w-48" />
          <ASkeleton className="h-10 w-full" />
        </APageBody>
      }
    >
      <SalesPageInner />
    </Suspense>
  );
}

"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  Download,
  Eye,
  Mail,
  Printer,
  Sigma,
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
  AKpiCard,
  APageSection,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  type AComboboxOption,
} from "@/components/a";
import { BarList, DonutChart, TrendChart } from "@/components/analytics/charts";
import {
  DocumentContextMenu,
  DocumentTotalsDialog,
  useDocumentContextMenu,
  type DocumentMenuAction,
  type DocumentTotals,
  type DocumentTotalsSection,
} from "@/components/document-context-menu";
import { downloadCsv } from "@/lib/analytics-format";
import { useShellLocale } from "@/hooks/use-status-label";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { useRouteReachable } from "@/hooks/use-route-reachable";
import { formatIntlDate, formatIntlDateTime, formatIntlNumber } from "@/lib/i18n/format";
import { useUiT } from "@/lib/i18n/route-labels";
import type { ShellLocale } from "@/lib/i18n/locale";
import { softSelect } from "@/lib/d294-ui";
import { fetchCustomers } from "@/lib/customers";
import { fetchApBills, type FinApBill } from "@/lib/finance";
import { fetchBulletins, fetchEmployees, type Bulletin, type HrEmployee } from "@/lib/hr";
import { fetchSuppliers, type Supplier } from "@/lib/suppliers";
import {
  confirmDisbursement,
  createDisbursement,
  disbursementDocumentLabels,
  downloadCashDocument,
  fetchCashPosition,
  fetchDisbursementStats,
  fetchDisbursements,
  openCashDocument,
  printCashDocument,
  sendCashDocument,
  type CashDisbursement,
  type CashDisbursementCategory,
  type CashDisbursementSort,
  type CashDisbursementStats,
  type CashMethod,
  type CashPosition,
} from "@/lib/cash";
import { CashDocumentActions } from "./cash-document-actions";

const PAGE_SIZE = 100;

const CATEGORY_LABELS: Record<CashDisbursementCategory, string> = {
  SUPPLIER: "Fournisseur / facture AP",
  SALARY: "Salaire RH",
  EXPENSE: "Dépense interne",
  ADVANCE: "Avance / remboursement",
};

const CATEGORY_SHORT: Record<CashDisbursementCategory, string> = {
  SUPPLIER: "Fournisseur",
  SALARY: "Salaire",
  EXPENSE: "Dépense",
  ADVANCE: "Avance",
};

const PAYEE_LABELS: Record<string, string> = {
  SUPPLIER: "Fournisseur",
  EMPLOYEE: "Salarié",
  CUSTOMER: "Client",
  OTHER: "Autre",
  LIBRE: "Nom libre",
};

const METHOD_LABELS: Record<CashMethod, string> = {
  CASH: "Espèces",
  BANK_TRANSFER: "Virement",
  CARD: "Carte",
  CHEQUE: "Chèque",
  BILL_OF_EXCHANGE: "Traite",
  OTHER: "Autre",
};

const INSTRUMENT_METHODS: CashMethod[] = ["CHEQUE", "BILL_OF_EXCHANGE"];

const PERIODS = [
  { id: "7", label: "7 jours" },
  { id: "30", label: "30 jours" },
  { id: "90", label: "90 jours" },
  { id: "365", label: "12 mois" },
  { id: "all", label: "Tout" },
] as const;

type PeriodId = (typeof PERIODS)[number]["id"];

function periodRange(period: PeriodId): { from?: string; to?: string } {
  if (period === "all") return {};
  const days = Number(period);
  const to = new Date();
  const from = new Date(to.getTime() - (days - 1) * 86_400_000);
  return { from: from.toISOString(), to: to.toISOString() };
}

function money(value: string | number, locale: ShellLocale): string {
  return `${formatIntlNumber(Number(value), locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })} TND`;
}

function disbursementTotalsSection(
  items: CashDisbursement[],
  label: string,
  locale: ShellLocale,
): DocumentTotalsSection {
  let confirmed = 0;
  let drafts = 0;
  let confirmedCount = 0;
  let draftCount = 0;
  for (const item of items) {
    const amount = Number(item.amount) || 0;
    if (item.status === "CONFIRMED") {
      confirmed += amount;
      confirmedCount += 1;
    } else {
      drafts += amount;
      draftCount += 1;
    }
  }
  return {
    label,
    rows: [
      {
        label: `Confirmés (${confirmedCount})`,
        value: money(confirmed, locale),
      },
      { label: `Brouillons (${draftCount})`, value: money(drafts, locale) },
      {
        label: `Total (${items.length})`,
        value: money(confirmed + drafts, locale),
        emphasis: true,
      },
    ],
  };
}

function shortDate(value: string, locale: ShellLocale): string {
  return formatIntlDate(value, locale, { dateStyle: "short" });
}

function when(iso: string, locale: ShellLocale): string {
  return formatIntlDateTime(iso, locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

type LoadState<T> =
  | { kind: "loading" }
  | { kind: "ok"; items: T[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type StatsState =
  | { kind: "loading" }
  | { kind: "ok"; data: CashDisbursementStats }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type PositionState =
  | { kind: "loading" }
  | { kind: "ok"; data: CashPosition }
  | { kind: "error"; message: string };

type FilterState = {
  status: "" | "DRAFT" | "CONFIRMED";
  category: "" | CashDisbursementCategory;
  method: "" | CashMethod;
  supplierId: string;
  from: string;
  to: string;
};

const EMPTY_FILTERS: FilterState = {
  status: "",
  category: "",
  method: "",
  supplierId: "",
  from: "",
  to: "",
};

type DisbursementForm = {
  category: CashDisbursementCategory;
  supplierId: string | null;
  supplierLabel: string;
  employeeId: string | null;
  employeeLabel: string;
  customerId: string | null;
  customerLabel: string;
  billId: string | null;
  billLabel: string;
  bulletinId: string | null;
  bulletinLabel: string;
  payeeName: string;
  method: CashMethod;
  reference: string;
  bank: string;
  dueDate: string;
  notes: string;
  amount: string;
  paidAt: string;
};

const EMPTY_FORM: DisbursementForm = {
  category: "SUPPLIER",
  supplierId: null,
  supplierLabel: "",
  employeeId: null,
  employeeLabel: "",
  customerId: null,
  customerLabel: "",
  billId: null,
  billLabel: "",
  bulletinId: null,
  bulletinLabel: "",
  payeeName: "",
  method: "BANK_TRANSFER",
  reference: "",
  bank: "",
  dueDate: "",
  notes: "",
  amount: "",
  paidAt: "",
};

function disbursementPayee(item: CashDisbursement): {
  href: string | null;
  name: string;
  detail: string | null;
} {
  if (item.supplierId)
    return {
      href: `/suppliers/${item.supplierId}`,
      name: item.supplierName ?? item.payeeName,
      detail: item.payeeName !== item.supplierName ? item.payeeName : null,
    };
  if (item.employeeId)
    return {
      href: `/hr/employees/${item.employeeId}`,
      name: item.employeeName ?? item.payeeName,
      detail: item.payeeName !== item.employeeName ? item.payeeName : null,
    };
  if (item.customerId)
    return {
      href: `/customers/${item.customerId}`,
      name: item.customerName ?? item.payeeName,
      detail: item.payeeName !== item.customerName ? item.payeeName : null,
    };
  return { href: null, name: item.payeeName, detail: null };
}

export function CashDisbursementsTab() {
  const locale = useShellLocale();
  const { t } = useUiT();
  const { data: registry } = useMeRegistry();
  const reachable = useRouteReachable();
  // Employee & payslip lookup lives in the HR API (gated by the `hr` module):
  // skip it when the active registry does not expose HR.
  const hrOn = registry.modules.some((m) => m.key === "hr");
  const [disbursements, setDisbursements] = useState<
    LoadState<CashDisbursement>
  >({ kind: "loading" });
  const [stats, setStats] = useState<StatsState>({ kind: "loading" });
  const [position, setPosition] = useState<PositionState>({ kind: "loading" });
  const [period, setPeriod] = useState<PeriodId>("30");
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [search, setSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sort, setSort] = useState<CashDisbursementSort>("date_desc");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [form, setForm] = useState<DisbursementForm>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [supplierOpts, setSupplierOpts] = useState<AComboboxOption[]>([]);
  const [billOpts, setBillOpts] = useState<AComboboxOption[]>([]);
  const [customerOpts, setCustomerOpts] = useState<AComboboxOption[]>([]);
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [bulletins, setBulletins] = useState<Bulletin[]>([]);
  const [bills, setBills] = useState<FinApBill[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [optLoading, setOptLoading] = useState(false);
  const menu = useDocumentContextMenu();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [totals, setTotals] = useState<DocumentTotals | null>(null);
  const [docBusy, setDocBusy] = useState(false);
  const [actionNote, setActionNote] = useState<string | null>(null);
  const supplierTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const billTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadList = useCallback(async () => {
    setDisbursements({ kind: "loading" });
    const res = await fetchDisbursements({
      take: PAGE_SIZE,
      status: filters.status || undefined,
      category: filters.category || undefined,
      method: filters.method || undefined,
      supplierId: filters.supplierId || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      q: searchQuery || undefined,
      sort,
    });
    if (!res.ok) {
      setNextCursor(null);
      setDisbursements(
        res.status === 403
          ? { kind: "forbidden", message: res.message }
          : { kind: "error", message: res.message },
      );
      return;
    }
    setDisbursements({ kind: "ok", items: res.data.items });
    setNextCursor(res.data.nextCursor);
  }, [filters, searchQuery, sort]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    const res = await fetchDisbursements({
      take: PAGE_SIZE,
      status: filters.status || undefined,
      category: filters.category || undefined,
      method: filters.method || undefined,
      supplierId: filters.supplierId || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      q: searchQuery || undefined,
      sort,
      cursor: nextCursor,
    });
    setLoadingMore(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setDisbursements((prev) =>
      prev.kind === "ok"
        ? { kind: "ok", items: [...prev.items, ...res.data.items] }
        : { kind: "ok", items: res.data.items },
    );
    setNextCursor(res.data.nextCursor);
  }, [nextCursor, loadingMore, filters, searchQuery, sort]);

  const loadStats = useCallback(async () => {
    setStats({ kind: "loading" });
    const res = await fetchDisbursementStats(periodRange(period));
    if (!res.ok) {
      setStats(
        res.status === 403
          ? { kind: "forbidden", message: res.message }
          : { kind: "error", message: res.message },
      );
      return;
    }
    setStats({ kind: "ok", data: res.data });
  }, [period]);

  const loadPosition = useCallback(async () => {
    setPosition({ kind: "loading" });
    const res = await fetchCashPosition();
    setPosition(
      res.ok
        ? { kind: "ok", data: res.data }
        : { kind: "error", message: res.message },
    );
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    void loadPosition();
  }, [loadPosition]);

  useEffect(() => {
    if (!hrOn) return;
    void fetchEmployees(undefined, "ACTIVE").then((res) => {
      if (res.ok) setEmployees(res.data.items);
    });
    void fetchBulletins({ limit: 50 }).then((res) => {
      if (res.ok) setBulletins(res.data.items);
    });
  }, [hrOn]);

  const refreshSuppliers = useCallback(async (query: string) => {
    setOptLoading(true);
    const res = await fetchSuppliers(query, "ACTIVE");
    setOptLoading(false);
    if (!res.ok) return;
    const items = [...res.data.items].sort((a, b) =>
      a.legalName.localeCompare(b.legalName, "fr"),
    );
    setSuppliers(items);
    setSupplierOpts(
      items.map((s) => ({
        id: s.id,
        label: `${s.code} — ${s.legalName}`,
      })),
    );
  }, []);

  const refreshBills = useCallback(
    async (query: string, supplierId?: string | null) => {
      setOptLoading(true);
      const res = await fetchApBills({ q: query, status: "POSTED", limit: 50 });
      setOptLoading(false);
      if (!res.ok) return;
      const items = supplierId
        ? res.data.items.filter((b) => b.supplierId === supplierId)
        : res.data.items;
      setBills(items);
      setBillOpts(
        items.map((b) => ({
          id: b.id,
          label: `${b.number} — ${b.vendorName} · ${money(b.amountTotal, locale)}`,
        })),
      );
    },
    [locale],
  );

  const refreshCustomers = useCallback(async (query: string) => {
    setOptLoading(true);
    const res = await fetchCustomers(query);
    setOptLoading(false);
    if (!res.ok) return;
    setCustomerOpts(
      res.data.items.map((c) => ({
        id: c.id,
        label: `${c.code} — ${c.legalName}`,
      })),
    );
  }, []);

  useEffect(() => {
    if (!drawer) return;
    void refreshBills("");
    void refreshCustomers("");
  }, [drawer, refreshBills, refreshCustomers]);

  useEffect(() => {
    void refreshSuppliers("");
  }, [refreshSuppliers]);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setSearchQuery(search.trim()), 250);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [search]);

  function schedule(
    ref: { current: ReturnType<typeof setTimeout> | null },
    fn: (text: string) => void,
    text: string,
  ) {
    if (ref.current) clearTimeout(ref.current);
    ref.current = setTimeout(() => fn(text), 200);
  }

  const employeeOpts = useMemo(
    () =>
      employees
        .filter((e) =>
          e.displayName
            .toLowerCase()
            .includes(form.employeeLabel.trim().toLowerCase()),
        )
        .map((e) => ({
          id: e.id,
          label: e.matricule
            ? `${e.matricule} — ${e.displayName}`
            : e.displayName,
        })),
    [employees, form.employeeLabel],
  );

  const bulletinOpts = useMemo(
    () =>
      bulletins
        .filter(
          (b) => !form.employeeId || b.employeeId === form.employeeId,
        )
        .map((b) => ({
          id: b.id,
          label: `${b.number} — ${b.periodYm} · ${money(b.netPay, locale)}`,
        })),
    [bulletins, form.employeeId, locale],
  );

  async function onCreate() {
    const amount = Number(form.amount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError("Montant invalide.");
      return;
    }
    if (
      INSTRUMENT_METHODS.includes(form.method) &&
      !form.reference.trim()
    ) {
      setFormError("Le numéro du chèque ou de la traite est obligatoire.");
      return;
    }
    if (
      form.category === "SUPPLIER" &&
      !form.supplierId &&
      !form.billId &&
      !form.payeeName.trim()
    ) {
      setFormError("Sélectionnez un fournisseur, une facture ou un nom.");
      return;
    }
    if (
      form.category === "SALARY" &&
      !form.employeeId &&
      !form.bulletinId
    ) {
      setFormError("Sélectionnez un salarié ou un bulletin.");
      return;
    }
    if (
      form.category === "EXPENSE" &&
      !form.payeeName.trim()
    ) {
      setFormError("Indiquez le bénéficiaire de la dépense.");
      return;
    }
    if (
      form.category === "ADVANCE" &&
      !form.customerId &&
      !form.employeeId &&
      !form.payeeName.trim()
    ) {
      setFormError("Indiquez le bénéficiaire de l’avance.");
      return;
    }

    setBusy(true);
    setFormError(null);
    const res = await createDisbursement({
      category: form.category,
      supplierId:
        form.category === "SUPPLIER"
          ? (form.supplierId ?? undefined)
          : undefined,
      employeeId:
        form.category === "SALARY"
          ? (form.employeeId ?? undefined)
          : undefined,
      customerId:
        form.category === "ADVANCE"
          ? (form.customerId ?? undefined)
          : undefined,
      payeeName: form.payeeName.trim() || undefined,
      apBillId:
        form.category === "SUPPLIER"
          ? (form.billId ?? undefined)
          : undefined,
      bulletinId:
        form.category === "SALARY"
          ? (form.bulletinId ?? undefined)
          : undefined,
      method: form.method,
      reference: form.reference.trim() || undefined,
      bank: form.bank.trim() || undefined,
      dueDate: form.dueDate
        ? new Date(form.dueDate).toISOString()
        : undefined,
      notes: form.notes.trim() || undefined,
      amount,
      paidAt: form.paidAt ? new Date(form.paidAt).toISOString() : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawer(false);
    setForm(EMPTY_FORM);
    void loadList();
    void loadStats();
    void loadPosition();
  }

  async function onConfirm(item: CashDisbursement) {
    setActionError(null);
    const res = await confirmDisbursement(item.id);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    void loadList();
    void loadStats();
    void loadPosition();
  }

  const filtered = useMemo(() => {
    if (disbursements.kind !== "ok") return [];
    const q = search.trim().toLowerCase();
    if (!q) return disbursements.items;
    return disbursements.items.filter((item) =>
      [
        item.number,
        item.payeeName,
        item.supplierName ?? "",
        item.employeeName ?? "",
        item.customerName ?? "",
        item.reference ?? "",
        item.apBillNumber ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [disbursements, search]);

  const selectedItems = useMemo(
    () => filtered.filter((item) => selectedIds.has(item.id)),
    [filtered, selectedIds],
  );

  function toggleSelect(disbursementId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(disbursementId)) next.delete(disbursementId);
      else next.add(disbursementId);
      return next;
    });
  }

  async function runDoc(
    task: () => Promise<{ ok: boolean; message?: string }>,
  ) {
    if (docBusy) return;
    setDocBusy(true);
    setActionError(null);
    setActionNote(null);
    const res = await task();
    setDocBusy(false);
    if (!res.ok) setActionError(res.message ?? "Action impossible.");
  }

  async function sendDoc(item: CashDisbursement) {
    if (docBusy) return;
    setDocBusy(true);
    setActionError(null);
    setActionNote(null);
    const res = await sendCashDocument("disbursement", item.id);
    setDocBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setActionNote(`Ordre de virement envoyé à ${res.data.sentTo}.`);
  }

  function openDisbursementTotals(item: CashDisbursement) {
    const withinSelection = selectedIds.has(item.id);
    const sections = [
      disbursementTotalsSection([item], `Ordre ${item.number}`, locale),
    ];
    if (withinSelection && selectedItems.length > 1) {
      sections.push(
        disbursementTotalsSection(
          selectedItems,
          `Sélection · ${selectedItems.length} décaissements`,
          locale,
        ),
      );
    }
    setTotals({
      title: "Total décaissement",
      subtitle: [item.payeeName, PAYEE_LABELS[item.payeeType], item.method]
        .filter(Boolean)
        .join(" · "),
      sections,
    });
  }

  function disbursementMenuActions(
    item: CashDisbursement,
  ): DocumentMenuAction[] {
    const inSelection = selectedIds.has(item.id);
    const confirmed = item.status === "CONFIRMED";
    const doc = disbursementDocumentLabels(item.method);
    return [
      {
        id: "preview",
        label: `Aperçu · ${doc.title}`,
        icon: <Eye />,
        disabled: !confirmed || docBusy,
        onSelect: () =>
          void runDoc(() => openCashDocument("disbursement", item.id)),
      },
      {
        id: "print",
        label: `Imprimer ${doc.article}${doc.action}`,
        icon: <Printer />,
        disabled: !confirmed || docBusy,
        onSelect: () =>
          void runDoc(() => printCashDocument("disbursement", item.id)),
      },
      {
        id: "download",
        label: `Télécharger ${doc.article}${doc.action}`,
        icon: <Download />,
        disabled: !confirmed || docBusy,
        onSelect: () =>
          void runDoc(() => downloadCashDocument("disbursement", item.id)),
      },
      {
        id: "send",
        label: "Envoyer par e-mail",
        hint: confirmed
          ? `${doc.title} au bénéficiaire`
          : "Confirmez le décaissement d’abord",
        icon: <Mail />,
        disabled: !confirmed || docBusy,
        onSelect: () => void sendDoc(item),
      },
      {
        id: "select",
        label: inSelection ? "Retirer de la sélection" : "Sélectionner",
        icon: <CheckSquare />,
        separatorBefore: true,
        onSelect: () => toggleSelect(item.id),
      },
      {
        id: "total",
        label: "Total",
        hint: "Document + sélection",
        icon: <Sigma />,
        onSelect: () => openDisbursementTotals(item),
      },
    ];
  }

  const listKpis = useMemo(() => {
    let confirmedAmount = 0;
    let confirmedCount = 0;
    let draftAmount = 0;
    let draftCount = 0;
    for (const item of filtered) {
      const amount = Number(item.amount);
      if (item.status === "CONFIRMED") {
        confirmedAmount += amount;
        confirmedCount += 1;
      } else {
        draftAmount += amount;
        draftCount += 1;
      }
    }
    return {
      confirmedAmount,
      confirmedCount,
      draftAmount,
      draftCount,
      average: confirmedCount > 0 ? confirmedAmount / confirmedCount : 0,
    };
  }, [filtered]);

  function exportCsv() {
    downloadCsv(
      `caisse-decaissements-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        [
          "Numéro",
          "Date",
          "Bénéficiaire",
          "Type",
          "Catégorie",
          "Mode",
          "Référence",
          "Facture AP",
          "Bulletin",
          "Montant",
          "Statut",
          "Règlement AP",
        ],
        ...filtered.map((item) => [
          item.number,
          when(item.paidAt, locale),
          item.payeeName,
          PAYEE_LABELS[item.payeeType] ?? item.payeeType,
          CATEGORY_SHORT[item.category],
          METHOD_LABELS[item.method],
          item.reference ?? "",
          item.apBillNumber ?? "",
          item.bulletinNumber ?? "",
          item.amount,
          item.status === "CONFIRMED" ? "Confirmé" : "Brouillon",
          item.finPaymentNumber ?? "",
        ]),
      ],
    );
  }

  const positionData = position.kind === "ok" ? position.data : null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <AButton
          onClick={() => {
            setFormError(null);
            setForm(EMPTY_FORM);
            setDrawer(true);
          }}
        >
          Nouveau décaissement
        </AButton>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Décaissé (confirmé)"
          value={money(listKpis.confirmedAmount, locale)}
        />
        <AKpiCard
          label="En attente de confirmation"
          value={money(listKpis.draftAmount, locale)}
          delta={`${listKpis.draftCount} brouillon(s)`}
          deltaTone={listKpis.draftCount > 0 ? "warning" : "neutral"}
        />
        <AKpiCard
          label="Décaissements confirmés"
          value={String(listKpis.confirmedCount)}
        />
        <AKpiCard label="Ticket moyen" value={money(listKpis.average, locale)} />
      </div>

      <AFilterBar
        search={
          <AInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher numéro, bénéficiaire, référence, facture…"
            aria-label="Rechercher un décaissement"
          />
        }
        filters={
          <>
            <select
              className={softSelect}
              value={filters.status}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  status: e.target.value as FilterState["status"],
                })
              }
              aria-label="Filtrer par statut"
            >
              <option value="">Tous statuts</option>
              <option value="DRAFT">Brouillon</option>
              <option value="CONFIRMED">Confirmé</option>
            </select>
            <select
              className={softSelect}
              value={filters.category}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  category: e.target.value as FilterState["category"],
                })
              }
              aria-label="Filtrer par catégorie"
            >
              <option value="">Toutes catégories</option>
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              className={softSelect}
              value={filters.method}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  method: e.target.value as FilterState["method"],
                })
              }
              aria-label="Filtrer par mode"
            >
              <option value="">Tous modes</option>
              {Object.entries(METHOD_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              className={softSelect}
              value={filters.supplierId}
              onChange={(e) =>
                setFilters({ ...filters, supplierId: e.target.value })
              }
              aria-label="Filtrer par fournisseur"
            >
              <option value="">Tous fournisseurs</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.legalName}
                </option>
              ))}
            </select>
            <AInput
              type="date"
              value={filters.from}
              onChange={(e) => setFilters({ ...filters, from: e.target.value })}
              aria-label="Du"
            />
            <AInput
              type="date"
              value={filters.to}
              onChange={(e) => setFilters({ ...filters, to: e.target.value })}
              aria-label="Au"
            />
          </>
        }
        utilities={
          <>
            <AButton
              variant={sort.startsWith("date") ? "primary" : "secondary"}
              size="sm"
              aria-label="Trier par date"
              onClick={() =>
                setSort((current) =>
                  current === "date_desc" ? "date_asc" : "date_desc",
                )
              }
            >
              Date{" "}
              {sort === "date_asc" ? (
                <ArrowUp className="size-3.5" aria-hidden />
              ) : (
                <ArrowDown className="size-3.5" aria-hidden />
              )}
            </AButton>
            <AButton
              variant={sort.startsWith("amount") ? "primary" : "secondary"}
              size="sm"
              aria-label="Trier par montant"
              onClick={() =>
                setSort((current) =>
                  current === "amount_desc" ? "amount_asc" : "amount_desc",
                )
              }
            >
              Montant{" "}
              {sort === "amount_asc" ? (
                <ArrowUp className="size-3.5" aria-hidden />
              ) : (
                <ArrowDown className="size-3.5" aria-hidden />
              )}
            </AButton>
            <AButton
              variant="secondary"
              size="sm"
              onClick={exportCsv}
              disabled={filtered.length === 0}
            >
              Exporter CSV
            </AButton>
            <AButton
              variant="secondary"
              size="sm"
              onClick={() => {
                void loadList();
                void loadStats();
                void loadPosition();
              }}
            >
              Actualiser
            </AButton>
          </>
        }
      />

      {actionError ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
          {actionError}
        </p>
      ) : null}

      {actionNote ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-surface-2 px-3 py-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
          {actionNote}
        </p>
      ) : null}

      {selectedItems.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 px-3 py-2">
          <p className="text-[length:var(--a-text-sm)] text-a-fg">
            <span className="font-medium">{selectedItems.length}</span>{" "}
            décaissement{selectedItems.length > 1 ? "s" : ""} sélectionné
            {selectedItems.length > 1 ? "s" : ""}
            {" · "}
            <span className="a-mono a-tabular">
              {money(
                selectedItems.reduce(
                  (sum, item) => sum + (Number(item.amount) || 0),
                  0,
                ),
                locale,
              )}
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
                  subtitle: `${selectedItems.length} décaissement${selectedItems.length > 1 ? "s" : ""}`,
                  sections: [
                    disbursementTotalsSection(
                      selectedItems,
                      `Sélection · ${selectedItems.length} décaissements`,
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
                setSelectedIds(new Set(filtered.map((item) => item.id)))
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

      {disbursements.kind === "loading" ? (
        <ASkeleton />
      ) : disbursements.kind === "forbidden" ? (
        <AForbiddenState message={disbursements.message} />
      ) : disbursements.kind === "error" ? (
        <AErrorState
          message={disbursements.message}
          retryable
          onRetry={() => void loadList()}
        />
      ) : filtered.length === 0 ? (
        <AEmptyState
          title="Aucun décaissement"
          description="Réglez un fournisseur, un salaire ou une dépense pour commencer."
        />
      ) : (
        <ASoftTable className="min-w-[64rem]">
          <ASoftThead>
            <tr>
              <ASoftTh>Numéro</ASoftTh>
              <ASoftTh>Date</ASoftTh>
              <ASoftTh>Bénéficiaire</ASoftTh>
              <ASoftTh>Catégorie</ASoftTh>
              <ASoftTh>Mode</ASoftTh>
              <ASoftTh>Référence</ASoftTh>
              <ASoftTh className="text-right">Montant</ASoftTh>
              <ASoftTh>Statut</ASoftTh>
              <ASoftTh>Action</ASoftTh>
            </tr>
          </ASoftThead>
          <tbody>
            {filtered.map((item) => {
              const payee = disbursementPayee(item);
              return (
                <ASoftTr
                  key={item.id}
                  tabIndex={0}
                  className={
                    selectedIds.has(item.id) ? "bg-a-accent/10" : undefined
                  }
                  onContextMenu={(event) =>
                    menu.openFromEvent(event, disbursementMenuActions(item), {
                      title: `Ordre ${item.number}`,
                      subtitle: `${item.payeeName} · ${money(item.amount, locale)}`,
                    })
                  }
                  onKeyDown={(event) =>
                    menu.openFromKeyboard(event, disbursementMenuActions(item), {
                      title: `Ordre ${item.number}`,
                      subtitle: `${item.payeeName} · ${money(item.amount, locale)}`,
                    })
                  }
                  onTouchStart={(event) =>
                    menu.longPressStart(event, disbursementMenuActions(item), {
                      title: `Ordre ${item.number}`,
                    })
                  }
                  onTouchMove={menu.longPressMove}
                  onTouchEnd={menu.longPressCancel}
                  onClick={(event) => {
                    if (menu.consumeSuppressedClick()) return;
                    if (event.ctrlKey || event.metaKey) {
                      event.preventDefault();
                      toggleSelect(item.id);
                    }
                  }}
                >
                  <ASoftTd className="a-mono">{item.number}</ASoftTd>
                  <ASoftTd className="text-a-fg-subtle">
                    {when(item.paidAt, locale)}
                  </ASoftTd>
                  <ASoftTd>
                    {payee.href && reachable(payee.href) ? (
                      <Link
                        href={payee.href}
                        className="text-a-fg hover:underline"
                      >
                        {payee.name}
                      </Link>
                    ) : (
                      payee.name
                    )}
                    <span className="ml-2 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      {PAYEE_LABELS[item.payeeType] ?? item.payeeType}
                    </span>
                    {item.apBillId ? (
                      <Link
                        href={`/finance/ap-bills/${item.apBillId}`}
                        className="ml-2 a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle hover:underline"
                      >
                        {item.apBillNumber ?? "Facture AP"}
                      </Link>
                    ) : null}
                    {item.bulletinId ? (
                      <span className="ml-2 a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        {item.bulletinNumber ?? "Bulletin"}
                      </span>
                    ) : null}
                  </ASoftTd>
                  <ASoftTd>
                    <ABadge
                      tone={item.category === "SALARY" ? "accent" : "neutral"}
                    >
                      {CATEGORY_SHORT[item.category]}
                    </ABadge>
                  </ASoftTd>
                  <ASoftTd>
                    <ABadge tone={item.method === "CASH" ? "warning" : "info"}>
                      {METHOD_LABELS[item.method]}
                    </ABadge>
                  </ASoftTd>
                  <ASoftTd
                    className="text-a-fg-muted"
                    title={
                      item.dueDate ? `Échéance ${shortDate(item.dueDate, locale)}` : undefined
                    }
                  >
                    {item.reference ?? "—"}
                    {item.bank ? (
                      <span className="ml-1 text-a-fg-subtle">· {item.bank}</span>
                    ) : null}
                  </ASoftTd>
                  <ASoftTd className="a-mono a-tabular text-right">
                    {money(item.amount, locale)}
                  </ASoftTd>
                  <ASoftTd>
                    <ABadge
                      tone={item.status === "CONFIRMED" ? "success" : "warning"}
                    >
                      {item.status === "CONFIRMED" ? "Confirmé" : "Brouillon"}
                    </ABadge>
                  </ASoftTd>
                  <ASoftTd>
                    <div className="flex flex-wrap items-center gap-2">
                      {item.status === "DRAFT" ? (
                        <AButton
                          size="sm"
                          variant="secondary"
                          onClick={() => void onConfirm(item)}
                        >
                          Confirmer
                        </AButton>
                      ) : (
                        <>
                          {item.apBillId ? (
                            <Link
                              href={`/finance/ap-bills/${item.apBillId}`}
                              className="a-action-quiet text-[length:var(--a-text-sm)]"
                            >
                              Facture AP
                            </Link>
                          ) : item.finPaymentNumber ? (
                            <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                              {item.finPaymentNumber}
                            </span>
                          ) : null}
                          <CashDocumentActions
                            kind="disbursement"
                            id={item.id}
                            status={item.status}
                            method={item.method}
                          />
                        </>
                      )}
                    </div>
                  </ASoftTd>
                </ASoftTr>
              );
            })}
          </tbody>
        </ASoftTable>
      )}

      {disbursements.kind === "ok" && nextCursor ? (
        <div className="flex justify-center">
          <AButton
            variant="secondary"
            size="sm"
            onClick={() => void loadMore()}
            disabled={loadingMore}
          >
            {loadingMore ? "Chargement…" : "Charger l’historique"}
          </AButton>
        </div>
      ) : null}

      <APageSection
        title="Position caisse"
        description="Dernière clôture + encaissements espèces − décaissements espèces."
      >
        {position.kind === "loading" ? (
          <ASkeleton />
        ) : position.kind === "error" ? (
          <AErrorState
            message={position.message}
            retryable
            onRetry={() => void loadPosition()}
          />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <AKpiCard
                label={
                  positionData && !positionData.basis
                    ? `${t("Fond de caisse")} · ${t("Aucune clôture")}`
                    : t("Fond de caisse")
                }
                value={
                  positionData?.basis
                    ? money(positionData.basis.actualAmt, locale)
                    : "—"
                }
                delta={positionData?.basis?.number}
              />
              <AKpiCard
                label="Encaissements espèces depuis"
                value={positionData ? money(positionData.since.cashIn, locale) : "—"}
                delta={
                  positionData
                    ? `${positionData.since.collectionCount} encaissement(s)`
                    : undefined
                }
              />
              <AKpiCard
                label="Décaissements espèces depuis"
                value={positionData ? money(positionData.since.cashOut, locale) : "—"}
                delta={
                  positionData
                    ? `${positionData.since.disbursementCount} décaissement(s)`
                    : undefined
                }
              />
              <AKpiCard
                label="Position estimée"
                value={positionData ? money(positionData.position, locale) : "—"}
                deltaTone={
                  positionData && Number(positionData.position) < 0
                    ? "danger"
                    : "neutral"
                }
              />
            </div>
            <p className="mt-3 text-[length:var(--a-text-sm)] text-a-fg-muted">
              Aujourd’hui :{" "}
              <span className="a-mono a-tabular text-a-success">
                +{money(positionData?.today.cashIn ?? 0, locale)}
              </span>{" "}
              /{" "}
              <span className="a-mono a-tabular text-a-warning">
                −{money(positionData?.today.cashOut ?? 0, locale)}
              </span>
              {positionData?.basis
                ? ` · depuis ${positionData.basis.number} (${shortDate(positionData.basis.closedAt, locale)})`
                : " · aucune clôture de référence"}
            </p>
          </>
        )}
      </APageSection>

      <div className="flex flex-wrap items-end justify-between gap-2 pt-2">
        <div>
          <h2 className="text-[length:var(--a-text-lg)] font-medium tracking-[var(--a-tracking-title)] text-a-fg">
            Statistiques de décaissement
          </h2>
          <p className="mt-0.5 text-[length:var(--a-text-sm)] text-a-fg-muted">
            Montants confirmés sur la période sélectionnée.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {PERIODS.map((item) => (
            <AButton
              key={item.id}
              size="sm"
              variant={period === item.id ? "primary" : "secondary"}
              onClick={() => setPeriod(item.id)}
            >
              {item.label}
            </AButton>
          ))}
        </div>
      </div>

      {stats.kind === "loading" ? (
        <ASkeleton />
      ) : stats.kind === "forbidden" ? (
        <AForbiddenState message={stats.message} />
      ) : stats.kind === "error" ? (
        <AErrorState
          message={stats.message}
          retryable
          onRetry={() => void loadStats()}
        />
      ) : (
        <>
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Total confirmé sur la période :{" "}
            <span className="a-mono a-tabular text-a-fg">
              {money(stats.data.totals.confirmedAmount, locale)}
            </span>{" "}
            · {stats.data.totals.confirmedCount} opération(s) · ticket moyen{" "}
            <span className="a-mono a-tabular text-a-fg">
              {money(stats.data.totals.average, locale)}
            </span>
          </p>
          <APageSection
            title="Tendance des décaissements"
            description="Montant confirmé par jour sur la période sélectionnée."
          >
            <TrendChart
              points={stats.data.daily.map((d) => ({
                label: shortDate(d.date, locale),
                value: Number(d.amount),
              }))}
              formatValue={(value) => money(value, locale)}
              ariaLabel="Décaissements par jour"
            />
          </APageSection>

          <div className="grid gap-3 lg:grid-cols-2">
            <APageSection title="Répartition par catégorie">
              <DonutChart
                items={stats.data.byCategory.map((c) => ({
                  label:
                    CATEGORY_SHORT[
                      c.category as CashDisbursementCategory
                    ] ?? c.category,
                  value: Number(c.amount),
                }))}
                formatValue={(value) => money(value, locale)}
                ariaLabel="Répartition par catégorie"
                centerLabel="Décaissé"
                emptyLabel="Aucun décaissement confirmé."
              />
            </APageSection>
            <APageSection title="Répartition par mode">
              <DonutChart
                items={stats.data.byMethod.map((m) => ({
                  label: METHOD_LABELS[m.method as CashMethod] ?? m.method,
                  value: Number(m.amount),
                }))}
                formatValue={(value) => money(value, locale)}
                ariaLabel="Répartition par mode de paiement"
                centerLabel="Décaissé"
                emptyLabel="Aucun décaissement confirmé."
              />
            </APageSection>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <APageSection
              title="Top fournisseurs payés"
              description="Montants confirmés et part du total."
            >
              <BarList
                items={stats.data.topSuppliers.map((s) => ({
                  label: s.supplierName,
                  value: Number(s.amount),
                  hint: `${s.count} règlement(s)${
                    s.lastPaidAt ? ` · dernier ${shortDate(s.lastPaidAt, locale)}` : ""
                  }`,
                }))}
                formatValue={(value) => money(value, locale)}
                ariaLabel="Top fournisseurs payés"
                emptyLabel="Aucun fournisseur payé sur la période."
              />
            </APageSection>
            <APageSection
              title="Top salariés payés"
              description="Salaires et avances confirmés sur la période."
            >
              <BarList
                items={stats.data.topEmployees.map((e) => ({
                  label: e.employeeName,
                  value: Number(e.amount),
                  hint: `${e.count} paiement(s)${
                    e.lastPaidAt ? ` · dernier ${shortDate(e.lastPaidAt, locale)}` : ""
                  }`,
                }))}
                formatValue={(value) => money(value, locale)}
                ariaLabel="Top salariés payés"
                emptyLabel="Aucun salarié payé sur la période."
              />
            </APageSection>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <APageSection
              title="Matières premières liées aux achats réglés"
              description="Valeur HT des réceptions rattachées aux factures AP décaissées."
            >
              <BarList
                items={stats.data.topFamilies.map((f) => ({
                  label: f.typeLabel ?? f.typeKey,
                  value: Number(f.amount),
                  hint: `${f.productCount} produit(s) · ${f.lineCount} ligne(s)`,
                }))}
                formatValue={(value) => money(value, locale)}
                ariaLabel="Familles de matières premières"
                emptyLabel="Aucune réception rattachée aux factures réglées."
              />
            </APageSection>
            <APageSection
              title="Adossement aux factures AP"
              description="Part des décaissements confirmés rattachés à une facture."
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <AKpiCard
                  label="Rattachés à une facture"
                  value={money(stats.data.apBills.linkedAmount, locale)}
                  delta={`${stats.data.apBills.linkedCount} décaissement(s)`}
                />
                <AKpiCard
                  label="Sans facture (hors AP)"
                  value={money(stats.data.apBills.unlinkedAmount, locale)}
                  delta={`${stats.data.apBills.unlinkedCount} décaissement(s)`}
                  deltaTone={
                    stats.data.apBills.unlinkedCount > 0 ? "warning" : "neutral"
                  }
                />
              </div>
              <p className="mt-3 text-[length:var(--a-text-sm)] text-a-fg-muted">
                Les décaissements fournisseurs rattachés à une facture AP sont
                visibles sur la fiche fournisseur et la facture. Les familles de
                matières premières viennent des réceptions liées à ces factures.
              </p>
            </APageSection>
          </div>
        </>
      )}

      <ADrawer
        open={drawer}
        onOpenChange={(open) => {
          if (!open) setDrawer(false);
        }}
        title="Nouveau décaissement"
        description="Fournisseur, salaire, dépense interne ou avance"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <AButton variant="secondary" onClick={() => setDrawer(false)}>
              Annuler
            </AButton>
            <AButton onClick={() => void onCreate()} disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer le brouillon"}
            </AButton>
          </div>
        }
      >
        <div className="space-y-5 p-4">
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}

          <AFormSection title="Catégorie">
            <div
              className="grid grid-cols-2 gap-2"
              role="radiogroup"
              aria-label="Catégorie de décaissement"
            >
              {(
                ["SUPPLIER", "SALARY", "EXPENSE", "ADVANCE"] as const
              ).map((category) => {
                const active = form.category === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setForm({ ...form, category })}
                    className={[
                      "rounded-[var(--a-radius-md)] border px-3 py-2 text-left text-[length:var(--a-text-sm)] transition",
                      active
                        ? "border-[var(--a-accent)] bg-a-accent-muted text-a-fg"
                        : "border-[var(--a-border-subtle)] text-a-fg-muted hover:text-a-fg",
                    ].join(" ")}
                  >
                    {CATEGORY_LABELS[category]}
                  </button>
                );
              })}
            </div>
          </AFormSection>

          <AFormSection title="Bénéficiaire">
            {form.category === "SUPPLIER" ? (
              <>
                <ACombobox
                  label="Fournisseur (optionnel)"
                  valueId={form.supplierId}
                  displayValue={form.supplierLabel}
                  options={supplierOpts}
                  loading={optLoading}
                  placeholder="Rechercher un fournisseur actif…"
                  onDisplayChange={(text) => {
                    if (form.supplierId) void refreshBills("", null);
                    setForm({
                      ...form,
                      supplierLabel: text,
                      supplierId: null,
                      billId: null,
                      billLabel: "",
                    });
                    schedule(
                      supplierTimer,
                      (value) => void refreshSuppliers(value),
                      text,
                    );
                  }}
                  onSelect={(opt) => {
                    const match = suppliers.find((s) => s.id === opt.id);
                    setForm({
                      ...form,
                      supplierId: opt.id,
                      supplierLabel: opt.label,
                      billId: null,
                      billLabel: "",
                      payeeName: match?.legalName ?? form.payeeName,
                    });
                    void refreshBills("", opt.id);
                  }}
                />
                <ACombobox
                  label="Facture AP à régler (optionnel)"
                  valueId={form.billId}
                  displayValue={form.billLabel}
                  options={billOpts}
                  loading={optLoading}
                  placeholder={
                    form.supplierId
                      ? "Factures du fournisseur sélectionné…"
                      : "Rechercher une facture postée…"
                  }
                  onDisplayChange={(text) => {
                    setForm({ ...form, billLabel: text, billId: null });
                    schedule(
                      billTimer,
                      (value) => void refreshBills(value, form.supplierId),
                      text,
                    );
                  }}
                  onSelect={(opt) => {
                    const bill = bills.find((b) => b.id === opt.id);
                    const remaining = bill
                      ? Number(bill.amountTotal) -
                        Number(bill.amountPaid ?? 0)
                      : NaN;
                    const supplier = bill?.supplierId
                      ? suppliers.find((s) => s.id === bill.supplierId)
                      : undefined;
                    setForm({
                      ...form,
                      billId: opt.id,
                      billLabel: opt.label,
                      supplierId: bill?.supplierId ?? form.supplierId,
                      supplierLabel: supplier
                        ? `${supplier.code} — ${supplier.legalName}`
                        : form.supplierLabel,
                      payeeName: bill?.vendorName ?? form.payeeName,
                      amount:
                        Number.isFinite(remaining) && remaining > 0
                          ? String(remaining)
                          : form.amount,
                    });
                  }}
                />
                <AField label="Nom du bénéficiaire (si hors référentiel)">
                  <AInput
                    value={form.payeeName}
                    onChange={(e) =>
                      setForm({ ...form, payeeName: e.target.value })
                    }
                    placeholder="Raison sociale ou nom"
                  />
                </AField>
              </>
            ) : null}

            {form.category === "SALARY" ? (
              <>
                <ACombobox
                  label="Salarié"
                  valueId={form.employeeId}
                  displayValue={form.employeeLabel}
                  options={employeeOpts}
                  placeholder="Rechercher un salarié…"
                  onDisplayChange={(text) =>
                    setForm({
                      ...form,
                      employeeLabel: text,
                      employeeId: null,
                      bulletinId: null,
                      bulletinLabel: "",
                    })
                  }
                  onSelect={(opt) => {
                    const match = employees.find((e) => e.id === opt.id);
                    setForm({
                      ...form,
                      employeeId: opt.id,
                      employeeLabel: opt.label,
                      bulletinId: null,
                      bulletinLabel: "",
                      payeeName: match?.displayName ?? form.payeeName,
                    });
                  }}
                />
                <ACombobox
                  label="Bulletin de paie (optionnel)"
                  valueId={form.bulletinId}
                  displayValue={form.bulletinLabel}
                  options={bulletinOpts}
                  placeholder={
                    form.employeeId
                      ? "Bulletins du salarié…"
                      : "Sélectionnez d’abord un salarié"
                  }
                  onOpen={() => undefined}
                  onDisplayChange={(text) =>
                    setForm({ ...form, bulletinLabel: text, bulletinId: null })
                  }
                  onSelect={(opt) => {
                    const bulletin = bulletins.find((b) => b.id === opt.id);
                    setForm({
                      ...form,
                      bulletinId: opt.id,
                      bulletinLabel: opt.label,
                      employeeId: bulletin?.employeeId ?? form.employeeId,
                      employeeLabel: bulletin?.employeeName ?? form.employeeLabel,
                      payeeName: bulletin?.employeeName ?? form.payeeName,
                      amount: bulletin?.netPay ?? form.amount,
                    });
                  }}
                />
              </>
            ) : null}

            {form.category === "ADVANCE" ? (
              <>
                <ACombobox
                  label="Client (optionnel)"
                  valueId={form.customerId}
                  displayValue={form.customerLabel}
                  options={customerOpts}
                  loading={optLoading}
                  placeholder="Rechercher un client…"
                  onDisplayChange={(text) => {
                    setForm({
                      ...form,
                      customerLabel: text,
                      customerId: null,
                    });
                    schedule(
                      customerTimer,
                      (value) => void refreshCustomers(value),
                      text,
                    );
                  }}
                  onSelect={(opt) => {
                    const matchLabel = opt.label.split(" — ")[1] ?? opt.label;
                    setForm({
                      ...form,
                      customerId: opt.id,
                      customerLabel: opt.label,
                      payeeName: matchLabel,
                    });
                  }}
                />
                <AField label="Nom du bénéficiaire (si hors référentiel)">
                  <AInput
                    value={form.payeeName}
                    onChange={(e) =>
                      setForm({ ...form, payeeName: e.target.value })
                    }
                    placeholder="Salarié, client ou autre"
                  />
                </AField>
              </>
            ) : null}

            {form.category === "EXPENSE" ? (
              <AField label="Bénéficiaire de la dépense">
                <AInput
                  value={form.payeeName}
                  onChange={(e) =>
                    setForm({ ...form, payeeName: e.target.value })
                  }
                  placeholder="Ex. carburant, fournitures, entretien…"
                />
              </AField>
            ) : null}
          </AFormSection>

          <AFormSection title="Paiement">
            <AField label="Mode de paiement">
              <select
                className={softSelect}
                value={form.method}
                onChange={(e) =>
                  setForm({ ...form, method: e.target.value as CashMethod })
                }
              >
                {Object.entries(METHOD_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </AField>
            <AField
              label={
                INSTRUMENT_METHODS.includes(form.method)
                  ? "Numéro du chèque / de la traite"
                  : "Référence (optionnel)"
              }
            >
              <AInput
                value={form.reference}
                onChange={(e) =>
                  setForm({ ...form, reference: e.target.value })
                }
                placeholder={
                  INSTRUMENT_METHODS.includes(form.method)
                    ? "Obligatoire"
                    : "Référence du paiement"
                }
              />
            </AField>
            {INSTRUMENT_METHODS.includes(form.method) ? (
              <>
                <AField label="Banque (optionnel)">
                  <AInput
                    value={form.bank}
                    onChange={(e) =>
                      setForm({ ...form, bank: e.target.value })
                    }
                  />
                </AField>
                <AField label="Échéance (optionnel)">
                  <AInput
                    type="date"
                    value={form.dueDate}
                    onChange={(e) =>
                      setForm({ ...form, dueDate: e.target.value })
                    }
                  />
                </AField>
              </>
            ) : null}
            <AField label="Montant net payé (TND)">
              <AInput
                type="number"
                min={0}
                step="0.001"
                value={form.amount}
                onChange={(e) =>
                  setForm({ ...form, amount: e.target.value })
                }
              />
            </AField>
            <AField label="Date de paiement (optionnel)">
              <AInput
                type="date"
                value={form.paidAt}
                onChange={(e) =>
                  setForm({ ...form, paidAt: e.target.value })
                }
              />
            </AField>
            <AField label="Notes (optionnel)">
              <AInput
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Précisions pour le règlement et la comptabilité"
              />
            </AField>
          </AFormSection>

          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Le brouillon ne touche ni la caisse ni la comptabilité. À la
            confirmation : règlement AP (net, RAS fournisseur), écriture
            comptable — débit 401 fournisseur, 421 personnel, 601 charges ou 409
            avances, crédit caisse 53 en espèces ou banque 512 — et mise à jour
            de la position caisse.
          </p>
        </div>
      </ADrawer>
      <DocumentContextMenu state={menu.state} onClose={menu.close} />
      <DocumentTotalsDialog
        totals={totals}
        onClose={() => setTotals(null)}
      />
    </>
  );
}

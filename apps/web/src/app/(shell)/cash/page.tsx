"use client";
import { ModuleInsights } from "@/components/analytics/module-insights";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  APageBody,
  AScreenHeader,
  ASkeleton,
  ATabs,
  AInput,
  ASoftTable,
  ASoftThead,
  ASoftTr,
  ASoftTh,
  ASoftTd,
  ABadge,
  AButton,
  ADrawer,
  AField,
  AFormSection,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AFilterBar,
  AKpiCard,
  APageSection,
  ACombobox,
  type AComboboxOption,
} from "@/components/a";
import { BarList, DonutChart, GaugeChart, TrendChart } from "@/components/analytics/charts";
import { downloadCsv } from "@/lib/analytics-format";
import { useShellLocale } from "@/hooks/use-status-label";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { formatIntlDate, formatIntlDateTime, formatIntlNumber } from "@/lib/i18n/format";
import type { ShellLocale } from "@/lib/i18n/locale";
import { softSelect } from "@/lib/d294-ui";
import { fetchCustomers } from "@/lib/customers";
import { fetchEmployees, type HrEmployee } from "@/lib/hr";
import {
  approveClose,
  confirmCollection,
  createClose,
  createCollection,
  fetchCashPosition,
  fetchCashStats,
  fetchCloses,
  fetchCollections,
  fetchVariances,
  type CashClose,
  type CashCollection,
  type CashMethod,
  type CashPayerType,
  type CashStats,
} from "@/lib/cash";
import { CashDocumentActions } from "./cash-document-actions";

type Tab = "collections" | "stats" | "close" | "variances";

const TABS = [
  { id: "collections", label: "Encaissements" },
  { id: "stats", label: "Statistiques" },
  { id: "close", label: "Clôture caisse" },
  { id: "variances", label: "Écarts" },
] as const;

type LoadState<T> =
  | { kind: "loading" }
  | { kind: "ok"; items: T[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type StatsState =
  | { kind: "loading" }
  | { kind: "ok"; data: CashStats }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

const PAGE_SIZE = 100;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AMOUNT_RE = /^\d+(?:[.,]\d{1,3})?$/;

const COLLECTION_LABELS: Record<CashCollection["status"], string> = {
  DRAFT: "Brouillon",
  CONFIRMED: "Confirmé",
};

const CLOSE_LABELS: Record<CashClose["status"], string> = {
  CLOSED: "Clôturée",
  PENDING_APPROVAL: "À approuver",
  APPROVED: "Approuvée",
};

const METHOD_LABELS: Record<CashMethod, string> = {
  CASH: "Espèces",
  BANK_TRANSFER: "Virement",
  CARD: "Carte",
  CHEQUE: "Chèque",
  BILL_OF_EXCHANGE: "Traite",
  OTHER: "Autre",
};

const PAYER_LABELS: Record<CashPayerType, string> = {
  CLIENT: "Client direct",
  DRIVER: "Remise livreur",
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

function shortDate(value: string, locale: ShellLocale): string {
  return formatIntlDate(value, locale, { dateStyle: "short" });
}

function when(iso: string, locale: ShellLocale): string {
  return formatIntlDateTime(iso, locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function toState<T>(
  res:
    | { ok: true; data: { items: T[] } }
    | { ok: false; status: number; message: string },
): LoadState<T> {
  if (!res.ok) {
    return res.status === 403
      ? { kind: "forbidden", message: res.message }
      : { kind: "error", message: res.message };
  }
  return { kind: "ok", items: res.data.items };
}

type CollectionForm = {
  payerType: CashPayerType;
  customerId: string | null;
  customerLabel: string;
  driverId: string | null;
  driverLabel: string;
  method: CashMethod;
  reference: string;
  bank: string;
  dueDate: string;
  notes: string;
  amount: string;
  collectedAt: string;
};

type FilterState = {
  status: "" | "DRAFT" | "CONFIRMED";
  payerType: "" | CashPayerType;
  method: "" | CashMethod;
  from: string;
  to: string;
};

const EMPTY_FILTERS: FilterState = {
  status: "",
  payerType: "",
  method: "",
  from: "",
  to: "",
};

function CashWorkspace() {
  const locale = useShellLocale();
  const { data: registry } = useMeRegistry();
  // Employee lookup lives in the HR API (gated by the `hr` module): skip it
  // when the active registry does not expose HR.
  const hrOn = registry.modules.some((m) => m.key === "hr");
  const fmtMoney = (value: string | number) => money(value, locale);
  const fmtShortDate = (value: string) => shortDate(value, locale);
  const fmtWhen = (iso: string) => when(iso, locale);
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const tab: Tab =
    rawTab === "stats" || rawTab === "close" || rawTab === "variances"
      ? rawTab
      : "collections";

  useEffect(() => {
    if (rawTab === "disbursements") router.replace("/cash/decaissements");
  }, [rawTab, router]);

  const [collections, setCollections] = useState<LoadState<CashCollection>>({
    kind: "loading",
  });
  const [stats, setStats] = useState<StatsState>({ kind: "loading" });
  const [period, setPeriod] = useState<PeriodId>("30");
  const [closes, setCloses] = useState<LoadState<CashClose>>({
    kind: "loading",
  });
  const [variances, setVariances] = useState<LoadState<CashClose>>({
    kind: "loading",
  });
  const [drivers, setDrivers] = useState<HrEmployee[]>([]);
  const [customerOpts, setCustomerOpts] = useState<AComboboxOption[]>([]);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [search, setSearch] = useState("");
  const [drawer, setDrawer] = useState<"collection" | "close" | null>(() =>
    searchParams.get("create") === "1" ? "collection" : null,
  );
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [collectionForm, setCollectionForm] = useState<CollectionForm>(() => {
    const amount = searchParams.get("amount") ?? "";
    const driverId = searchParams.get("driverId") ?? "";
    const customerId = searchParams.get("customerId") ?? "";
    const hasDriver = UUID_RE.test(driverId);
    return {
      payerType: hasDriver ? "DRIVER" : "CLIENT",
      customerId: UUID_RE.test(customerId) ? customerId : null,
      customerLabel: searchParams.get("customerName") ?? "",
      driverId: hasDriver ? driverId : null,
      driverLabel: "",
      method: "CASH",
      reference: "",
      bank: "",
      dueDate: "",
      notes: "",
      amount: AMOUNT_RE.test(amount) ? amount.replace(",", ".") : "",
      collectedAt: "",
    };
  });
  const [closeForm, setCloseForm] = useState({
    expectedAmt: "",
    actualAmt: "",
    closedAt: "",
  });
  const [positionHint, setPositionHint] = useState<string | null>(null);
  const customerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadCollections = useCallback(async () => {
    setCollections({ kind: "loading" });
    setCollections(
      toState(
        await fetchCollections({
          take: PAGE_SIZE,
          status: filters.status || undefined,
          payerType: filters.payerType || undefined,
          method: filters.method || undefined,
          from: filters.from || undefined,
          to: filters.to || undefined,
        }),
      ),
    );
  }, [filters]);

  const loadStats = useCallback(async () => {
    setStats({ kind: "loading" });
    const res = await fetchCashStats(periodRange(period));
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

  const loadCloses = useCallback(async () => {
    setCloses({ kind: "loading" });
    setCloses(toState(await fetchCloses({ take: PAGE_SIZE })));
  }, []);

  const loadVariances = useCallback(async () => {
    setVariances({ kind: "loading" });
    setVariances(toState(await fetchVariances({ take: PAGE_SIZE })));
  }, []);

  useEffect(() => {
    if (tab === "collections") void loadCollections();
    else if (tab === "close") void loadCloses();
    else if (tab === "variances") void loadVariances();
  }, [tab, loadCollections, loadCloses, loadVariances]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (!hrOn) return;
    let cancelled = false;
    void fetchEmployees(undefined, "ACTIVE").then((res) => {
      if (cancelled || !res.ok) return;
      setDrivers(res.data.items);
      setCollectionForm((prev) => {
        if (!prev.driverId || prev.driverLabel) return prev;
        const match = res.data.items.find((d) => d.id === prev.driverId);
        return match ? { ...prev, driverLabel: match.displayName } : prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [hrOn]);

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
  }, []);

  useEffect(() => {
    if (drawer !== "collection") return;
    void refreshCustomers("");
    setCollectionForm((prev) => {
      if (!prev.customerId || prev.customerLabel) return prev;
      return prev;
    });
  }, [drawer, refreshCustomers]);

  function resetCollectionForm() {
    setCollectionForm({
      payerType: "CLIENT",
      customerId: null,
      customerLabel: "",
      driverId: null,
      driverLabel: "",
      method: "CASH",
      reference: "",
      bank: "",
      dueDate: "",
      notes: "",
      amount: "",
      collectedAt: "",
    });
  }

  function setTab(id: string) {
    router.replace(id === "collections" ? "/cash" : `/cash?tab=${id}`);
  }

  function scheduleCustomerSearch(text: string) {
    if (customerTimer.current) clearTimeout(customerTimer.current);
    customerTimer.current = setTimeout(() => void refreshCustomers(text), 200);
  }

  const driverOptions = useMemo(
    () =>
      drivers
        .filter((d) =>
          d.displayName
            .toLowerCase()
            .includes(collectionForm.driverLabel.trim().toLowerCase()),
        )
        .map((d) => ({ id: d.id, label: d.displayName })),
    [drivers, collectionForm.driverLabel],
  );

  async function onCreateCollection() {
    if (!collectionForm.customerId) {
      setFormError("Sélectionnez un client.");
      return;
    }
    if (collectionForm.payerType === "DRIVER" && !collectionForm.driverId) {
      setFormError("Sélectionnez le livreur qui a remis les fonds.");
      return;
    }
    const amount = Number(collectionForm.amount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError("Montant invalide.");
      return;
    }
    if (
      INSTRUMENT_METHODS.includes(collectionForm.method) &&
      !collectionForm.reference.trim()
    ) {
      setFormError("Le numéro du chèque ou de la traite est obligatoire.");
      return;
    }
    setBusy(true);
    setFormError(null);
    const res = await createCollection({
      payerType: collectionForm.payerType,
      customerId: collectionForm.customerId,
      driverId:
        collectionForm.payerType === "DRIVER"
          ? (collectionForm.driverId ?? undefined)
          : undefined,
      method: collectionForm.method,
      reference: collectionForm.reference.trim() || undefined,
      bank: collectionForm.bank.trim() || undefined,
      dueDate: collectionForm.dueDate
        ? new Date(collectionForm.dueDate).toISOString()
        : undefined,
      notes: collectionForm.notes.trim() || undefined,
      amount,
      collectedAt: collectionForm.collectedAt
        ? new Date(collectionForm.collectedAt).toISOString()
        : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawer(null);
    resetCollectionForm();
    void loadCollections();
    void loadStats();
    if (searchParams.get("create") === "1") router.replace("/cash");
  }

  async function onConfirm(collection: CashCollection) {
    setActionError(null);
    const res = await confirmCollection(collection.id);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    void loadCollections();
    void loadStats();
  }

  async function openCloseDrawer() {
    setFormError(null);
    setDrawer("close");
    setPositionHint(null);
    const res = await fetchCashPosition();
    if (!res.ok) return;
    const expected = Number(res.data.position).toFixed(3);
    setPositionHint(expected);
    setCloseForm((prev) =>
      prev.expectedAmt ? prev : { ...prev, expectedAmt: expected },
    );
  }

  async function onCreateClose() {
    setBusy(true);
    setFormError(null);
    const res = await createClose({
      expectedAmt: Number(closeForm.expectedAmt),
      actualAmt: Number(closeForm.actualAmt),
      closedAt: closeForm.closedAt
        ? new Date(closeForm.closedAt).toISOString()
        : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawer(null);
    setCloseForm({ expectedAmt: "", actualAmt: "", closedAt: "" });
    setPositionHint(null);
    void loadCloses();
    void loadVariances();
  }

  async function onApprove(close: CashClose) {
    setActionError(null);
    const res = await approveClose(close.id);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    void loadVariances();
  }

  function exportCsv() {
    if (collections.kind !== "ok") return;
    downloadCsv(`caisse-encaissements-${new Date().toISOString().slice(0, 10)}.csv`, [
      [
        "Numéro",
        "Date",
        "Client",
        "Type",
        "Livreur",
        "Mode",
        "Référence",
        "Banque",
        "Échéance",
        "Montant",
        "Statut",
        "Règlement Finance",
      ],
      ...filteredCollections.map((item) => [
        item.number,
        fmtWhen(item.collectedAt),
        item.customerName ?? "",
        PAYER_LABELS[item.payerType],
        item.driverName ?? "",
        METHOD_LABELS[item.method],
        item.reference ?? "",
        item.bank ?? "",
        item.dueDate ? fmtShortDate(item.dueDate) : "",
        item.amount,
        COLLECTION_LABELS[item.status],
        item.finPaymentId ?? "",
      ]),
    ]);
  }

  const filteredCollections = useMemo(() => {
    if (collections.kind !== "ok") return [];
    const q = search.trim().toLowerCase();
    if (!q) return collections.items;
    return collections.items.filter((item) =>
      [
        item.number,
        item.customerName ?? "",
        item.customerCode ?? "",
        item.driverName ?? "",
        item.reference ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [collections, search]);

  const statsData = stats.kind === "ok" ? stats.data : null;

  const count =
    tab === "collections"
      ? filteredCollections.length
      : tab === "close"
        ? closes.kind === "ok"
          ? closes.items.length
          : 0
        : tab === "variances"
          ? variances.kind === "ok"
            ? variances.items.length
            : 0
          : (statsData?.totals.count ?? 0);

  const description =
    tab === "collections"
      ? `${count} encaissement${count > 1 ? "s" : ""}`
      : tab === "stats"
        ? `${count} encaissement${count > 1 ? "s" : ""} sur la période`
        : tab === "close"
          ? `${count} clôture${count > 1 ? "s" : ""}`
          : `${count} écart${count > 1 ? "s" : ""} de caisse`;

  return (
    <>
      <AScreenHeader
        kicker="Caisse"
        title="Recouvrement caisse"
        description={description}
        primary={
          tab === "collections" ? (
            <AButton
              onClick={() => {
                setFormError(null);
                setDrawer("collection");
              }}
            >
              Nouvel encaissement
            </AButton>
          ) : tab === "close" ? (
            <AButton onClick={() => void openCloseDrawer()}>
              Clôturer la caisse
            </AButton>
          ) : undefined
        }
      />
      <APageBody>
        <ModuleInsights module="cash" className="mb-4" />
        <ATabs
          items={TABS}
          value={tab}
          onValueChange={setTab}
          variant="underline"
          ariaLabel="Onglets caisse"
        />

        {tab === "collections" ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 px-4 py-3">
            <div>
              <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                Décaissements
              </p>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Page indépendante : règlements fournisseurs, salaires, avances et
                dépenses.
              </p>
            </div>
            <Link
              href="/cash/decaissements"
              className="a-action-quiet text-[length:var(--a-text-sm)]"
            >
              Ouvrir les décaissements
            </Link>
          </div>
        ) : null}

        {actionError ? (
          <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {actionError}
          </p>
        ) : null}

        {tab === "collections" && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <AKpiCard
                label="Encaissé (confirmé)"
                value={statsData ? fmtMoney(statsData.totals.confirmedAmount) : "—"}
              />
              <AKpiCard
                label="En attente de confirmation"
                value={statsData ? fmtMoney(statsData.totals.draftAmount) : "—"}
                delta={
                  statsData ? `${statsData.totals.draftCount} brouillon(s)` : undefined
                }
                deltaTone={statsData && statsData.totals.draftCount > 0 ? "warning" : "neutral"}
              />
              <AKpiCard
                label="Encaissements confirmés"
                value={statsData ? String(statsData.totals.confirmedCount) : "—"}
              />
              <AKpiCard
                label="Ticket moyen"
                value={statsData ? fmtMoney(statsData.totals.average) : "—"}
              />
            </div>

            <AFilterBar
              search={
                <AInput
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher numéro, client, livreur, référence…"
                  aria-label="Rechercher un encaissement"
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
                    value={filters.payerType}
                    onChange={(e) =>
                      setFilters({
                        ...filters,
                        payerType: e.target.value as FilterState["payerType"],
                      })
                    }
                    aria-label="Filtrer par type de payeur"
                  >
                    <option value="">Tous payeurs</option>
                    <option value="CLIENT">Client direct</option>
                    <option value="DRIVER">Remise livreur</option>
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
                    aria-label="Filtrer par mode de paiement"
                  >
                    <option value="">Tous modes</option>
                    {Object.entries(METHOD_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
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
                  <AButton variant="secondary" size="sm" onClick={exportCsv}>
                    Exporter CSV
                  </AButton>
                  <AButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void loadCollections();
                      void loadStats();
                    }}
                  >
                    Actualiser
                  </AButton>
                </>
              }
            />

            {collections.kind === "loading" ? (
              <ASkeleton />
            ) : collections.kind === "forbidden" ? (
              <AForbiddenState message={collections.message} />
            ) : collections.kind === "error" ? (
              <AErrorState
                message={collections.message}
                retryable
                onRetry={() => void loadCollections()}
              />
            ) : filteredCollections.length === 0 ? (
              <AEmptyState
                title="Aucun encaissement"
                description="Enregistrez un paiement client direct ou une remise livreur pour commencer."
              />
            ) : (
              <ASoftTable className="min-w-[64rem]">
                <ASoftThead>
                  <tr>
                    <ASoftTh>Numéro</ASoftTh>
                    <ASoftTh>Date</ASoftTh>
                    <ASoftTh>Client</ASoftTh>
                    <ASoftTh>Type</ASoftTh>
                    <ASoftTh>Mode</ASoftTh>
                    <ASoftTh>Référence</ASoftTh>
                    <ASoftTh className="text-right">Montant</ASoftTh>
                    <ASoftTh>Statut</ASoftTh>
                    <ASoftTh>Action</ASoftTh>
                  </tr>
                </ASoftThead>
                <tbody>
                  {filteredCollections.map((item) => (
                    <ASoftTr key={item.id}>
                      <ASoftTd className="a-mono">{item.number}</ASoftTd>
                      <ASoftTd className="text-a-fg-subtle">
                        {fmtWhen(item.collectedAt)}
                      </ASoftTd>
                      <ASoftTd>
                        {item.customerId ? (
                          <Link
                            href={`/customers/${item.customerId}`}
                            className="text-a-fg hover:underline"
                          >
                            {item.customerName ?? item.customerCode ?? "Client"}
                          </Link>
                        ) : (
                          "—"
                        )}
                        {item.customerCode ? (
                          <span className="ml-2 a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                            {item.customerCode}
                          </span>
                        ) : null}
                      </ASoftTd>
                      <ASoftTd className="text-a-fg-muted">
                        {item.payerType === "DRIVER"
                          ? `Livreur · ${item.driverName ?? "—"}`
                          : PAYER_LABELS.CLIENT}
                      </ASoftTd>
                      <ASoftTd>
                        <ABadge tone={item.method === "CASH" ? "success" : "info"}>
                          {METHOD_LABELS[item.method]}
                        </ABadge>
                      </ASoftTd>
                      <ASoftTd
                        className="text-a-fg-muted"
                        title={
                          item.dueDate
                            ? `Échéance ${fmtShortDate(item.dueDate)}`
                            : undefined
                        }
                      >
                        {item.reference ?? "—"}
                        {item.bank ? (
                          <span className="ml-1 text-a-fg-subtle">· {item.bank}</span>
                        ) : null}
                      </ASoftTd>
                      <ASoftTd className="a-mono a-tabular text-right">
                        {fmtMoney(item.amount)}
                      </ASoftTd>
                      <ASoftTd>
                        <ABadge
                          tone={item.status === "CONFIRMED" ? "success" : "warning"}
                        >
                          {COLLECTION_LABELS[item.status]}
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
                              {item.finPaymentId ? (
                                <Link
                                  href={`/finance/payments/${item.finPaymentId}`}
                                  className="a-action-quiet text-[length:var(--a-text-sm)]"
                                >
                                  Règlement
                                </Link>
                              ) : null}
                              <CashDocumentActions
                                kind="collection"
                                id={item.id}
                                status={item.status}
                                method={item.method}
                              />
                            </>
                          )}
                        </div>
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
          </>
        )}

        {tab === "stats" && (
          <>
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
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <AKpiCard
                    label="Total encaissé"
                    value={fmtMoney(stats.data.totals.confirmedAmount)}
                  />
                  <AKpiCard
                    label="Encaissements"
                    value={String(stats.data.totals.confirmedCount)}
                    delta={`${stats.data.totals.draftCount} brouillon`}
                    deltaTone={
                      stats.data.totals.draftCount > 0 ? "warning" : "neutral"
                    }
                  />
                  <AKpiCard
                    label="Ticket moyen"
                    value={fmtMoney(stats.data.totals.average)}
                  />
                  <AKpiCard
                    label="Clients encaissés"
                    value={String(stats.data.topCustomers.length)}
                    delta="top 10"
                  />
                </div>

                <APageSection
                  title="Tendance des encaissements"
                  description="Montant confirmé par jour sur la période sélectionnée."
                >
                  <TrendChart
                    points={stats.data.daily.map((d) => ({
                      label: fmtShortDate(d.date),
                      value: Number(d.amount),
                    }))}
                    formatValue={(value) => fmtMoney(value)}
                    ariaLabel="Encaissements par jour"
                  />
                </APageSection>

                <div className="grid gap-3 lg:grid-cols-2">
                  <APageSection title="Répartition par mode">
                    <DonutChart
                      items={stats.data.byMethod.map((m) => ({
                        label:
                          METHOD_LABELS[m.method as CashMethod] ?? m.method,
                        value: Number(m.amount),
                      }))}
                      formatValue={(value) => fmtMoney(value)}
                      ariaLabel="Répartition par mode de paiement"
                      centerLabel="Encaissé"
                      emptyLabel="Aucun encaissement confirmé."
                    />
                  </APageSection>
                  <APageSection title="Client direct ou remise livreur">
                    <DonutChart
                      items={stats.data.byPayerType.map((p) => ({
                        label:
                          PAYER_LABELS[p.payerType as CashPayerType] ??
                          p.payerType,
                        value: Number(p.amount),
                      }))}
                      formatValue={(value) => fmtMoney(value)}
                      ariaLabel="Répartition par type de payeur"
                      centerLabel="Total"
                      emptyLabel="Aucun encaissement confirmé."
                    />
                  </APageSection>
                </div>

                <APageSection
                  title="Performance par livreur"
                  description="Montant reçu, part du total et nombre de clients encaissés."
                >
                  {stats.data.byDriver.length === 0 ? (
                    <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                      Aucune remise livreur sur la période.
                    </p>
                  ) : (
                    <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
                      {stats.data.byDriver.map((driver) => (
                        <article
                          key={driver.driverId}
                          className="a-card rounded-[var(--a-radius-md)] p-[var(--a-space-5)]"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-[length:var(--a-text-md)] font-medium text-a-fg">
                                {driver.driverName}
                              </p>
                              <p className="mt-0.5 text-[length:var(--a-text-xs)] text-a-fg-muted">
                                {driver.count} remise(s) · {driver.customerCount}{" "}
                                client(s)
                              </p>
                            </div>
                            <GaugeChart
                              value={driver.share}
                              size={80}
                              label="part du total"
                              ariaLabel={`Part de ${driver.driverName}`}
                              formatValue={(value) => `${value}%`}
                            />
                          </div>
                          <p className="a-mono a-tabular mt-2 text-[length:var(--a-text-lg)] text-a-fg">
                            {fmtMoney(driver.amount)}
                          </p>
                          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                            Ticket moyen {fmtMoney(driver.average)}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {driver.methods.map((m) => (
                              <ABadge key={m.method} tone="info">
                                {METHOD_LABELS[m.method as CashMethod] ?? m.method}
                              </ABadge>
                            ))}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </APageSection>

                <APageSection
                  title="Top clients encaissés"
                  description="Montants confirmés, remises livreurs et part du total."
                >
                  <BarList
                    items={stats.data.topCustomers.map((c) => ({
                      label: c.customerName
                        ? `${c.customerCode ?? ""} ${c.customerName}`.trim()
                        : (c.customerCode ?? "Client"),
                      value: Number(c.amount),
                      hint: `${c.count} encaissement(s) · ${c.driverCount} livreur(s)`,
                    }))}
                    formatValue={(value) => fmtMoney(value)}
                    ariaLabel="Top clients encaissés"
                    emptyLabel="Aucun client encaissé sur la période."
                  />
                </APageSection>
              </>
            )}
          </>
        )}

        {tab === "close" && (
          closes.kind === "loading" ? (
            <ASkeleton />
          ) : closes.kind === "forbidden" ? (
            <AForbiddenState message={closes.message} />
          ) : closes.kind === "error" ? (
            <AErrorState
              message={closes.message}
              retryable
              onRetry={() => void loadCloses()}
            />
          ) : closes.items.length === 0 ? (
            <AEmptyState
              title="Aucune clôture"
              description="Clôturez la caisse en fin de journée pour suivre les écarts."
            />
          ) : (
            <ASoftTable className="min-w-[52rem]">
              <ASoftThead>
                <tr>
                  <ASoftTh>Numéro</ASoftTh>
                  <ASoftTh>Date</ASoftTh>
                  <ASoftTh>Caissier</ASoftTh>
                  <ASoftTh>Attendu</ASoftTh>
                  <ASoftTh>Réel</ASoftTh>
                  <ASoftTh>Écart</ASoftTh>
                  <ASoftTh>Statut</ASoftTh>
                </tr>
              </ASoftThead>
              <tbody>
                {closes.items.map((item) => (
                  <ASoftTr key={item.id}>
                    <ASoftTd className="a-mono">{item.number}</ASoftTd>
                    <ASoftTd className="text-a-fg-subtle">
                      {fmtWhen(item.closedAt)}
                    </ASoftTd>
                    <ASoftTd>
                      {item.cashierName ?? item.cashierId.slice(0, 8)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {fmtMoney(item.expectedAmt)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {fmtMoney(item.actualAmt)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {fmtMoney(item.variance)}
                    </ASoftTd>
                    <ASoftTd>
                      <ABadge
                        tone={
                          item.status === "PENDING_APPROVAL"
                            ? "warning"
                            : "success"
                        }
                      >
                        {CLOSE_LABELS[item.status]}
                      </ABadge>
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )
        )}

        {tab === "variances" && (
          variances.kind === "loading" ? (
            <ASkeleton />
          ) : variances.kind === "forbidden" ? (
            <AForbiddenState message={variances.message} />
          ) : variances.kind === "error" ? (
            <AErrorState
              message={variances.message}
              retryable
              onRetry={() => void loadVariances()}
            />
          ) : variances.items.length === 0 ? (
            <AEmptyState
              title="Aucun écart"
              description="Les clôtures sans écart ne remontent pas ici."
            />
          ) : (
            <ASoftTable className="min-w-[52rem]">
              <ASoftThead>
                <tr>
                  <ASoftTh>Numéro</ASoftTh>
                  <ASoftTh>Date</ASoftTh>
                  <ASoftTh>Caissier</ASoftTh>
                  <ASoftTh>Écart</ASoftTh>
                  <ASoftTh>Statut</ASoftTh>
                  <ASoftTh>Action</ASoftTh>
                </tr>
              </ASoftThead>
              <tbody>
                {variances.items.map((item) => (
                  <ASoftTr key={item.id}>
                    <ASoftTd className="a-mono">{item.number}</ASoftTd>
                    <ASoftTd className="text-a-fg-subtle">
                      {fmtWhen(item.closedAt)}
                    </ASoftTd>
                    <ASoftTd>
                      {item.cashierName ?? item.cashierId.slice(0, 8)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      <ABadge tone={Number(item.variance) < 0 ? "danger" : "warning"}>
                        {fmtMoney(item.variance)}
                      </ABadge>
                    </ASoftTd>
                    <ASoftTd>
                      <ABadge
                        tone={
                          item.status === "PENDING_APPROVAL"
                            ? "warning"
                            : "success"
                        }
                      >
                        {CLOSE_LABELS[item.status]}
                      </ABadge>
                    </ASoftTd>
                    <ASoftTd>
                      {item.status === "PENDING_APPROVAL" ? (
                        <AButton
                          size="sm"
                          variant="secondary"
                          onClick={() => void onApprove(item)}
                        >
                          Approuver
                        </AButton>
                      ) : (
                        "—"
                      )}
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )
        )}
      </APageBody>

      <ADrawer
        open={drawer === "collection"}
        onOpenChange={(open) => {
          if (open) return;
          setDrawer(null);
          if (searchParams.get("create") === "1") router.replace("/cash");
        }}
        title="Nouvel encaissement"
        description="Paiement client (direct ou remis par un livreur)"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <AButton variant="secondary" onClick={() => setDrawer(null)}>
              Annuler
            </AButton>
            <AButton onClick={() => void onCreateCollection()} disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer"}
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

          <AFormSection title="Payeur">
            <AField label="Type de payeur">
              <div
                className="grid grid-cols-2 gap-2"
                role="radiogroup"
                aria-label="Type de payeur"
              >
                {(["CLIENT", "DRIVER"] as const).map((payer) => {
                  const active = collectionForm.payerType === payer;
                  return (
                    <button
                      key={payer}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        setCollectionForm({ ...collectionForm, payerType: payer })
                      }
                      className={[
                        "rounded-[var(--a-radius-md)] border px-3 py-2 text-[length:var(--a-text-sm)] transition",
                        active
                          ? "border-[var(--a-accent)] bg-a-accent-muted text-a-fg"
                          : "border-[var(--a-border-subtle)] text-a-fg-muted hover:text-a-fg",
                      ].join(" ")}
                    >
                      {PAYER_LABELS[payer]}
                    </button>
                  );
                })}
              </div>
            </AField>

            <ACombobox
              label="Client"
              valueId={collectionForm.customerId}
              displayValue={collectionForm.customerLabel}
              options={customerOpts}
              loading={customerLoading}
              placeholder="Rechercher un client…"
              onOpen={() => void refreshCustomers(collectionForm.customerLabel.trim())}
              onDisplayChange={(text) => {
                setCollectionForm({
                  ...collectionForm,
                  customerLabel: text,
                  customerId: null,
                });
                scheduleCustomerSearch(text);
              }}
              onSelect={(opt) =>
                setCollectionForm({
                  ...collectionForm,
                  customerId: opt.id,
                  customerLabel: opt.label,
                })
              }
            />

            {collectionForm.payerType === "DRIVER" ? (
              <ACombobox
                label="Livreur"
                valueId={collectionForm.driverId}
                displayValue={collectionForm.driverLabel}
                options={driverOptions}
                placeholder="Rechercher un livreur…"
                onDisplayChange={(text) =>
                  setCollectionForm({
                    ...collectionForm,
                    driverLabel: text,
                    driverId: null,
                  })
                }
                onSelect={(opt) =>
                  setCollectionForm({
                    ...collectionForm,
                    driverId: opt.id,
                    driverLabel: opt.label,
                  })
                }
              />
            ) : null}
          </AFormSection>

          <AFormSection title="Paiement">
            <AField label="Mode de paiement">
              <select
                className={softSelect}
                value={collectionForm.method}
                onChange={(e) =>
                  setCollectionForm({
                    ...collectionForm,
                    method: e.target.value as CashMethod,
                  })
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
                INSTRUMENT_METHODS.includes(collectionForm.method)
                  ? "Numéro du chèque / de la traite"
                  : "Référence (optionnel)"
              }
            >
              <AInput
                value={collectionForm.reference}
                onChange={(e) =>
                  setCollectionForm({
                    ...collectionForm,
                    reference: e.target.value,
                  })
                }
                placeholder={
                  INSTRUMENT_METHODS.includes(collectionForm.method)
                    ? "Obligatoire"
                    : "Référence du paiement"
                }
              />
            </AField>

            {INSTRUMENT_METHODS.includes(collectionForm.method) ? (
              <>
                <AField label="Banque (optionnel)">
                  <AInput
                    value={collectionForm.bank}
                    onChange={(e) =>
                      setCollectionForm({ ...collectionForm, bank: e.target.value })
                    }
                  />
                </AField>
                <AField label="Échéance (optionnel)">
                  <AInput
                    type="date"
                    value={collectionForm.dueDate}
                    onChange={(e) =>
                      setCollectionForm({
                        ...collectionForm,
                        dueDate: e.target.value,
                      })
                    }
                  />
                </AField>
              </>
            ) : null}

            <AField label="Montant (TND)">
              <AInput
                type="number"
                min={0}
                step="0.001"
                value={collectionForm.amount}
                onChange={(e) =>
                  setCollectionForm({ ...collectionForm, amount: e.target.value })
                }
              />
            </AField>

            <AField label="Date de collecte (optionnel)">
              <AInput
                type="date"
                value={collectionForm.collectedAt}
                onChange={(e) =>
                  setCollectionForm({
                    ...collectionForm,
                    collectedAt: e.target.value,
                  })
                }
              />
            </AField>

            <AField label="Notes (optionnel)">
              <AInput
                value={collectionForm.notes}
                onChange={(e) =>
                  setCollectionForm({ ...collectionForm, notes: e.target.value })
                }
                placeholder="Précisions pour le reçu et l’historique client"
              />
            </AField>
          </AFormSection>

          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            À la confirmation : reçu de caisse, règlement Finance imputé aux
            factures ouvertes du client, historique client et écriture comptable
            (Caisse 53 / Clients 411 en espèces, Banque 512 en virement ou
            chèque).
          </p>
        </div>
      </ADrawer>

      <ADrawer
        open={drawer === "close"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title="Clôture caisse"
        description="Rapprochement attendu / réel"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <AButton variant="secondary" onClick={() => setDrawer(null)}>
              Annuler
            </AButton>
            <AButton onClick={() => void onCreateClose()} disabled={busy}>
              {busy ? "Clôture…" : "Clôturer"}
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
          <AFormSection title="Rapprochement">
            {positionHint ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Attendu prérempli avec la position caisse (dernière clôture +
                encaissements espèces − décaissements espèces) :{" "}
                <span className="a-mono">{fmtMoney(positionHint)}</span>. Ajustez-le
                si besoin.
              </p>
            ) : null}
            <AField label="Montant attendu (TND)">
              <AInput
                type="number"
                min={0}
                step="0.001"
                value={closeForm.expectedAmt}
                onChange={(e) =>
                  setCloseForm({ ...closeForm, expectedAmt: e.target.value })
                }
              />
            </AField>
            <AField label="Montant réel (TND)">
              <AInput
                type="number"
                min={0}
                step="0.001"
                value={closeForm.actualAmt}
                onChange={(e) =>
                  setCloseForm({ ...closeForm, actualAmt: e.target.value })
                }
              />
            </AField>
            <AField label="Date de clôture (optionnel)">
              <AInput
                type="date"
                value={closeForm.closedAt}
                onChange={(e) =>
                  setCloseForm({ ...closeForm, closedAt: e.target.value })
                }
              />
            </AField>
          </AFormSection>
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Tout écart non nul passe en attente d’approbation.
          </p>
        </div>
      </ADrawer>
    </>
  );
}

export default function CashPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
    <Suspense fallback={<ASkeleton />}>
      <CashWorkspace />
    </Suspense>
    </div>
  );
}

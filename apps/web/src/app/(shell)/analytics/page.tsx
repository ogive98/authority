"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AKpiCard,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  APageBody,
  APageSection,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  ATabs,
} from "@/components/a";
import { BarList, ColumnChart, DonutChart, TrendChart } from "@/components/analytics/charts";
import {
  AnalyticsControlsProvider,
  CircularKpiRow,
  ComparativeKpiGrid,
  PanelEnrichment,
  RadarCard,
} from "@/components/analytics/insight-enrichment";
import { analyzeSeries } from "@/lib/analytics-insight";
import { BilanPanel, type BilanPreset } from "@/components/analytics/bilan-panel";
import {
  AnalyticsSection,
  AnalyticsVisibilityProvider,
  AnalyticsWidgetsMenu,
} from "@/components/analytics/analytics-visibility";
import { CrossMetricsPanel } from "@/components/analytics/cross-metrics";
import { LabelsPanel } from "@/components/analytics/labels-panel";
import { MaterialsPanel } from "@/components/analytics/materials-panel";
import {
  ConsumablesPanel,
  CustomerProductsPanel,
  PaymentsPanel,
} from "@/components/analytics/growth-panels";
import {
  DeliveryPanel,
  FinancePanel,
  InventoryPanel,
  OverviewPanel,
  ProcurementPanel,
  type OverviewPanelProps,
} from "@/components/analytics/domain-panels";
import { OrdersPanel } from "@/components/analytics/orders-panel";
import {
  fetchAnalyticsFilters,
  fetchBilanStats,
  fetchConsumablesStats,
  fetchCustomerProductStats,
  fetchDeliveryStats,
  fetchFinanceStats,
  fetchFuelStats,
  fetchHrStats,
  fetchInventoryStats,
  fetchLabelStats,
  fetchMaterialsStats,
  fetchOrderStats,
  fetchPaymentsStats,
  fetchProcurementStats,
  fetchSalesStats,
  saveConsumablesConfig,
  type AnalyticsGranularity,
  type AnalyticsLoadState,
  type FuelStats,
  type HrStats,
  type SalesStats,
} from "@/lib/analytics";
import {
  deltaLabel,
  deltaTone,
  downloadCsv,
  formatAsOf,
  formatBucket,
  formatInt,
  formatLiters,
  formatMoney,
  formatPct,
  formatQty,
} from "@/lib/analytics-format";
import { softSelect } from "@/lib/d294-ui";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { useLocaleStore } from "@/stores/locale-store";

const DAY_MS = 86_400_000;

const PERIODS = [
  { id: "7", label: "7 jours" },
  { id: "30", label: "30 jours" },
  { id: "90", label: "90 jours" },
  { id: "365", label: "12 mois" },
];

const SECTION_TABS = [
  { id: "overview", label: "Aperçu" },
  { id: "bilan", label: "Bilan" },
  { id: "fuel", label: "Carburant" },
  { id: "sales", label: "Ventes" },
  { id: "orders", label: "Commandes" },
  { id: "finance", label: "Finance" },
  { id: "inventory", label: "Stock" },
  { id: "materials", label: "Matières" },
  { id: "delivery", label: "Livraison" },
  { id: "procurement", label: "Achats" },
  { id: "products", label: "Produits" },
  { id: "payments", label: "Paiements" },
  { id: "customer-products", label: "Clients × produits" },
  { id: "consumables", label: "Consommables" },
  { id: "cash", label: "Caisse" },
  { id: "hr", label: "RH" },
];

const GRANULARITY_LABELS: Record<AnalyticsGranularity, string> = {
  day: "Jour",
  week: "Semaine",
  month: "Mois",
};

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

type FetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

function useAnalyticsState<T>(
  load: () => Promise<FetchResult<T>>,
  deps: unknown[],
  enabled = true,
): AnalyticsLoadState<T> {
  const [state, setState] = useState<AnalyticsLoadState<T>>(
    enabled ? { kind: "loading" } : { kind: "idle" },
  );
  useEffect(() => {
    if (!enabled) {
      setState({ kind: "idle" });
      return;
    }
    let cancelled = false;
    setState({ kind: "loading" });
    void load().then((result) => {
      if (cancelled) return;
      setState(
        result.ok
          ? { kind: "ok", data: result.data }
          : {
              kind: result.status === 403 ? "forbidden" : "error",
              message: result.message,
            },
      );
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled]);
  return state;
}

export default function AnalyticsPage() {
  const locale = useLocaleStore((state) => state.locale);
  const { data: meRegistry } = useMeRegistry();
  const canConfigConsumables = useMemo(
    () =>
      meRegistry.modules.some(
        (m) =>
          m.key === "settings" &&
          m.features.some((f) => f.id === "prefs" || f.id === "expertise"),
      ),
    [meRegistry.modules],
  );
  const [period, setPeriod] = useState("30");
  const [granularity, setGranularity] =
    useState<AnalyticsGranularity>("day");
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [productTypeKey, setProductTypeKey] = useState("");
  const [productId, setProductId] = useState("");
  const [compare, setCompare] = useState(false);
  const [tab, setTab] = useState("overview");
  const [refreshKey, setRefreshKey] = useState(0);
  const [consumablesSaving, setConsumablesSaving] = useState(false);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    if (requested && SECTION_TABS.some((entry) => entry.id === requested)) {
      setTab(requested);
    }
  }, []);

  const range = useMemo(() => {
    const days = Number(period);
    const to = new Date();
    const from = new Date(to.getTime() - (days - 1) * DAY_MS);
    return { from: isoDay(from), to: isoDay(to) };
  }, [period]);

  const previousRange = useMemo(() => {
    const days = Number(period);
    const to = new Date(new Date(`${range.from}T00:00:00Z`).getTime() - DAY_MS);
    const from = new Date(to.getTime() - (days - 1) * DAY_MS);
    return { from: isoDay(from), to: isoDay(to) };
  }, [period, range.from]);

  const query = useMemo(
    () => ({
      from: range.from,
      to: range.to,
      granularity,
      vehicleId: vehicleId || undefined,
      driverId: driverId || undefined,
      customerId: customerId || undefined,
      supplierId: supplierId || undefined,
      productTypeKey: productTypeKey || undefined,
    }),
    [
      range.from,
      range.to,
      granularity,
      vehicleId,
      driverId,
      customerId,
      supplierId,
      productTypeKey,
    ],
  );

  const previousQuery = useMemo(
    () => ({ ...query, from: previousRange.from, to: previousRange.to }),
    [query, previousRange.from, previousRange.to],
  );

  const orderQuery = useMemo(
    () => ({ ...query, productId: productId || undefined }),
    [query, productId],
  );

  const onOverview = tab === "overview";
  const needsFuel = onOverview || tab === "fuel";
  const needsSales = onOverview || tab === "sales" || tab === "products";
  const needsOrders = onOverview || tab === "orders";
  const needsFinance = onOverview || tab === "finance";
  const needsInventory = onOverview || tab === "inventory";
  const needsDelivery = onOverview || tab === "delivery";
  const needsProcurement = onOverview || tab === "procurement";
  const needsMaterials = onOverview || tab === "materials";
  const needsLabels = tab === "delivery";
  const needsBilan = tab === "bilan";
  const needsPayments = tab === "payments";
  const needsCustomerProducts = tab === "customer-products";
  const needsConsumables = tab === "consumables";
  const needsHr = tab === "hr";
  const needsCash = tab === "cash";

  const filters = useAnalyticsState(() => fetchAnalyticsFilters(), [refreshKey]);
  const fuel = useAnalyticsState(
    () => fetchFuelStats(query),
    [query, refreshKey],
    needsFuel,
  );
  const sales = useAnalyticsState(
    () => fetchSalesStats(query),
    [query, refreshKey],
    needsSales,
  );
  const orders = useAnalyticsState(
    () => fetchOrderStats(orderQuery),
    [orderQuery, refreshKey],
    needsOrders,
  );
  const finance = useAnalyticsState(
    () => fetchFinanceStats(query),
    [query, refreshKey],
    needsFinance,
  );
  const inventory = useAnalyticsState(
    () => fetchInventoryStats(query),
    [query, refreshKey],
    needsInventory,
  );
  const delivery = useAnalyticsState(
    () => fetchDeliveryStats(query),
    [query, refreshKey],
    needsDelivery,
  );
  const procurement = useAnalyticsState(
    () => fetchProcurementStats(query),
    [query, refreshKey],
    needsProcurement,
  );
  const materials = useAnalyticsState(
    () => fetchMaterialsStats(query),
    [query, refreshKey],
    needsMaterials,
  );
  const labels = useAnalyticsState(
    () => fetchLabelStats(query),
    [query, refreshKey],
    needsLabels,
  );
  const bilan = useAnalyticsState(
    () => fetchBilanStats(query),
    [query, refreshKey],
    needsBilan,
  );
  const payments = useAnalyticsState(
    () => fetchPaymentsStats(query),
    [query, refreshKey],
    needsPayments,
  );
  const customerProducts = useAnalyticsState(
    () => fetchCustomerProductStats(orderQuery),
    [orderQuery, refreshKey],
    needsCustomerProducts,
  );
  const consumables = useAnalyticsState(
    () => fetchConsumablesStats(orderQuery),
    [orderQuery, refreshKey],
    needsConsumables,
  );
  const hr = useAnalyticsState(
    () => fetchHrStats(query),
    [query, refreshKey],
    needsHr,
  );
  const cashPayments = useAnalyticsState(
    () => fetchPaymentsStats({ ...query, method: "CASH" }),
    [query, refreshKey],
    needsCash,
  );

  const saveConsumables = async (productIds: string[]) => {
    setConsumablesSaving(true);
    try {
      const result = await saveConsumablesConfig(productIds);
      if (!result.ok) {
        return result.message;
      }
      setRefreshKey((key) => key + 1);
      return null;
    } finally {
      setConsumablesSaving(false);
    }
  };

  const prevFuel = useAnalyticsState(
    () => fetchFuelStats(previousQuery),
    [previousQuery, refreshKey],
    compare && needsFuel,
  );
  const prevSales = useAnalyticsState(
    () => fetchSalesStats(previousQuery),
    [previousQuery, refreshKey],
    compare && needsSales,
  );
  const prevFinance = useAnalyticsState(
    () => fetchFinanceStats(previousQuery),
    [previousQuery, refreshKey],
    compare && needsFinance,
  );
  const prevInventory = useAnalyticsState(
    () => fetchInventoryStats(previousQuery),
    [previousQuery, refreshKey],
    compare && needsInventory,
  );
  const prevDelivery = useAnalyticsState(
    () => fetchDeliveryStats(previousQuery),
    [previousQuery, refreshKey],
    compare && needsDelivery,
  );
  const prevProcurement = useAnalyticsState(
    () => fetchProcurementStats(previousQuery),
    [previousQuery, refreshKey],
    compare && needsProcurement,
  );
  const prevMaterials = useAnalyticsState(
    () => fetchMaterialsStats(previousQuery),
    [previousQuery, refreshKey],
    compare && needsMaterials,
  );
  const prevBilan = useAnalyticsState(
    () => fetchBilanStats(previousQuery),
    [previousQuery, refreshKey],
    compare && needsBilan,
  );
  const prevLabels = useAnalyticsState(
    () => fetchLabelStats(previousQuery),
    [previousQuery, refreshKey],
    compare && needsLabels,
  );

  const changePeriod = (id: string) => {
    setPeriod(id);
    const days = Number(id);
    setGranularity(days <= 31 ? "day" : days <= 120 ? "week" : "month");
  };

  const bilanPreset: BilanPreset =
    period === "7" ? "week" : period === "365" ? "year" : "month";
  const setBilanPreset = (preset: BilanPreset) => {
    if (preset === "week") {
      setPeriod("7");
      setGranularity("day");
    } else if (preset === "month") {
      setPeriod("30");
      setGranularity("week");
    } else {
      setPeriod("365");
      setGranularity("month");
    }
  };

  const pick = <T,>(state: AnalyticsLoadState<T>): T | null =>
    state.kind === "ok" ? state.data : null;

  const controlsValue = useMemo(
    () => ({ granularity, setGranularity }),
    [granularity],
  );

  const filtersData = pick(filters);
  const fuelData = pick(fuel);
  const salesData = pick(sales);
  const ordersData = pick(orders);
  const financeData = pick(finance);
  const inventoryData = pick(inventory);
  const deliveryData = pick(delivery);
  const procurementData = pick(procurement);
  const materialsData = pick(materials);
  const asOf =
    fuelData?.asOf ??
    salesData?.asOf ??
    ordersData?.asOf ??
    financeData?.asOf ??
    inventoryData?.asOf ??
    deliveryData?.asOf ??
    procurementData?.asOf ??
    materialsData?.asOf;
  const anyLoading = [
    fuel,
    sales,
    orders,
    finance,
    inventory,
    delivery,
    procurement,
    materials,
    bilan,
  ].some((state) => state.kind === "loading");

  const previousOf = <T,>(state: AnalyticsLoadState<T>): T | null =>
    compare ? pick(state) : null;

  const overviewProps: OverviewPanelProps = {
    fuel: fuelData,
    sales: salesData,
    finance: financeData,
    inventory: inventoryData,
    delivery: deliveryData,
    procurement: procurementData,
    granularity,
    locale,
    loading: anyLoading,
    onTab: setTab,
  };

  return (
    <>
      <AScreenHeader
        kicker="Analytics"
        title="Statistiques"
        description="Agrégats réels — Bilan (semaine, mois, année), Carburant, Ventes, Commandes, Finance, Stock, Matières, Livraison, Achats, Produits, Paiements (liquide, chèque, virement), Clients × produits, Consommables, Caisse, RH. Filtre Jour / Semaine / Mois, rapport express, zones de pointe et de creux, comparaison, export CSV et accès direct aux modules."
        primary={
          <div className="flex flex-wrap items-center gap-2">
            <AButton
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                window.location.href = "/reports";
              }}
            >
              Rapports — Bilan
            </AButton>
            <AButton
              type="button"
              size="sm"
              onClick={() => setRefreshKey((key) => key + 1)}
            >
              Actualiser
            </AButton>
          </div>
        }
      />

      <APageBody>
        {filters.kind === "forbidden" ? (
          <AForbiddenState message={filters.message} />
        ) : filters.kind === "error" ? (
          <AErrorState
            message={filters.message}
            retryable
            onRetry={() => setRefreshKey((key) => key + 1)}
          />
        ) : (
          <AnalyticsControlsProvider value={controlsValue}>
          <AnalyticsVisibilityProvider scope={tab}>
            <div className="space-y-5">
            <div className="a-card rounded-[var(--a-radius-md)] p-[var(--a-space-4)]">
              <div className="flex flex-wrap items-end gap-3">
                <ATabs
                  items={PERIODS}
                  value={period}
                  onValueChange={changePeriod}
                  ariaLabel="Période"
                />
                <label className="flex min-w-[8.5rem] flex-col gap-1">
                  <span className="text-[11px] font-medium text-a-fg-muted">
                    Granularité
                  </span>
                  <select
                    className={softSelect}
                    value={granularity}
                    onChange={(event) =>
                      setGranularity(
                        event.target.value as AnalyticsGranularity,
                      )
                    }
                  >
                    {(["day", "week", "month"] as const).map((value) => (
                      <option key={value} value={value}>
                        {GRANULARITY_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[10rem] flex-col gap-1">
                  <span className="text-[11px] font-medium text-a-fg-muted">
                    Véhicule
                  </span>
                  <select
                    className={softSelect}
                    value={vehicleId}
                    disabled={!filtersData?.modules.fleet}
                    onChange={(event) => setVehicleId(event.target.value)}
                  >
                    <option value="">Tous les véhicules</option>
                    {(filtersData?.vehicles ?? []).map((vehicle) => (
                      <option key={vehicle.id} value={vehicle.id}>
                        {vehicle.code} · {vehicle.plate}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[10rem] flex-col gap-1">
                  <span className="text-[11px] font-medium text-a-fg-muted">
                    Livreur
                  </span>
                  <select
                    className={softSelect}
                    value={driverId}
                    disabled={!filtersData?.modules.fleet}
                    onChange={(event) => setDriverId(event.target.value)}
                  >
                    <option value="">Tous les livreurs</option>
                    {(filtersData?.drivers ?? []).map((driver) => (
                      <option key={driver.id} value={driver.id}>
                        {driver.name} · {driver.matricule}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[12rem] flex-col gap-1">
                  <span className="text-[11px] font-medium text-a-fg-muted">
                    Client
                  </span>
                  <select
                    className={softSelect}
                    value={customerId}
                    disabled={!filtersData?.modules.sales}
                    onChange={(event) => setCustomerId(event.target.value)}
                  >
                    <option value="">Tous les clients</option>
                    {(filtersData?.customers ?? []).map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.code} · {customer.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[12rem] flex-col gap-1">
                  <span className="text-[11px] font-medium text-a-fg-muted">
                    Fournisseur
                  </span>
                  <select
                    className={softSelect}
                    value={supplierId}
                    disabled={!filtersData?.modules.procurement}
                    onChange={(event) => setSupplierId(event.target.value)}
                  >
                    <option value="">Tous les fournisseurs</option>
                    {(filtersData?.suppliers ?? []).map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.code} · {supplier.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[11rem] flex-col gap-1">
                  <span className="text-[11px] font-medium text-a-fg-muted">
                    Famille produit
                  </span>
                  <select
                    className={softSelect}
                    value={productTypeKey}
                    disabled={
                      !filtersData?.modules.inventory &&
                      !filtersData?.modules.procurement
                    }
                    onChange={(event) => setProductTypeKey(event.target.value)}
                  >
                    <option value="">Toutes les familles</option>
                    {(filtersData?.productTypes ?? []).map((family) => (
                      <option key={family.key} value={family.key}>
                        {family.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[12rem] flex-col gap-1">
                  <span className="text-[11px] font-medium text-a-fg-muted">
                    Produit
                  </span>
                  <select
                    className={softSelect}
                    value={productId}
                    disabled={!filtersData?.modules.sales}
                    onChange={(event) => setProductId(event.target.value)}
                  >
                    <option value="">Tous les produits</option>
                    {(filtersData?.products ?? []).map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.sku} · {product.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 pb-2 text-[11px] text-a-fg-muted">
                  <input
                    type="checkbox"
                    checked={compare}
                    onChange={(event) => setCompare(event.target.checked)}
                    style={{ accentColor: "var(--a-accent)" }}
                  />
                  Comparer à la période précédente
                </label>
                <div className="ml-auto flex flex-wrap items-center gap-3">
                  <AnalyticsWidgetsMenu />
                  <p className="text-[11px] text-a-fg-subtle">
                    Du {range.from} au {range.to}
                    {compare
                      ? ` · comparé au ${previousRange.from} – ${previousRange.to}`
                      : ""}
                    {asOf ? ` · mis à jour ${formatAsOf(asOf, locale)}` : ""}
                  </p>
                </div>
              </div>
            </div>

            <ATabs
              items={SECTION_TABS}
              value={tab}
              onValueChange={setTab}
              ariaLabel="Sections statistiques"
              variant="underline"
            />

            {tab === "overview" ? (
              <>
                <OverviewPanel {...overviewProps} />
                <CrossMetricsPanel
                  sales={salesData}
                  delivery={deliveryData}
                  fuel={fuelData}
                  materials={materialsData}
                  granularity={granularity}
                  locale={locale}
                />
              </>
            ) : null}
            {tab === "bilan" ? (
              <BilanPanel
                state={bilan}
                previous={previousOf(prevBilan)}
                granularity={granularity}
                locale={locale}
                preset={bilanPreset}
                onPreset={setBilanPreset}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "fuel" ? (
              <FuelPanel
                state={fuel}
                previous={previousOf(prevFuel)}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "sales" ? (
              <SalesPanel
                state={sales}
                previous={previousOf(prevSales)}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "orders" ? (
              <OrdersPanel
                state={orders}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "finance" ? (
              <FinancePanel
                state={finance}
                previous={previousOf(prevFinance)}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "inventory" ? (
              <InventoryPanel
                state={inventory}
                previous={previousOf(prevInventory)}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "materials" ? (
              <MaterialsPanel
                state={materials}
                previous={previousOf(prevMaterials)}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "delivery" ? (
              <>
                <DeliveryPanel
                  state={delivery}
                  previous={previousOf(prevDelivery)}
                  granularity={granularity}
                  locale={locale}
                  onRetry={() => setRefreshKey((key) => key + 1)}
                />
                <LabelsPanel
                  state={labels}
                  previous={previousOf(prevLabels)}
                  granularity={granularity}
                  locale={locale}
                  onRetry={() => setRefreshKey((key) => key + 1)}
                />
              </>
            ) : null}
            {tab === "procurement" ? (
              <ProcurementPanel
                state={procurement}
                previous={previousOf(prevProcurement)}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "products" ? (
              <ProductsPanel
                state={sales}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "payments" ? (
              <PaymentsPanel
                state={payments}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "customer-products" ? (
              <CustomerProductsPanel
                state={customerProducts}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "consumables" ? (
              <ConsumablesPanel
                state={consumables}
                products={filtersData?.products ?? []}
                onSaveConfig={saveConsumables}
                saving={consumablesSaving}
                canConfig={canConfigConsumables}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            {tab === "cash" ? (
              <div className="space-y-4">
                <p className="rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-3 py-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Vue Caisse : encaissements clients réglés en espèces
                  (paiements de méthode CASH) sur la période. Le détail des
                  sessions et mouvements de caisse reste dans le module Caisse.
                </p>
                <PaymentsPanel
                  state={cashPayments}
                  granularity={granularity}
                  locale={locale}
                  onRetry={() => setRefreshKey((key) => key + 1)}
                />
              </div>
            ) : null}
            {tab === "hr" ? (
              <HrPanel
                state={hr}
                granularity={granularity}
                locale={locale}
                onRetry={() => setRefreshKey((key) => key + 1)}
              />
            ) : null}
            </div>
          </AnalyticsVisibilityProvider>
          </AnalyticsControlsProvider>
        )}
      </APageBody>
    </>
  );
}

function FuelPanel({
  state,
  previous,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<FuelStats>;
  previous: FuelStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  if (state.kind === "loading" || state.kind === "idle") {
    return <ASkeleton className="h-72 w-full" />;
  }
  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }
  if (state.kind === "error") {
    return <AErrorState message={state.message} retryable onRetry={onRetry} />;
  }
  const data = state.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Flotte inactif"
        description="Activez Flotte pour suivre le carburant par véhicule, livreur et période."
      />
    );
  }
  const points = data.series.map((row) => ({
    label: formatBucket(row.bucket, granularity, locale),
    value: row.liters,
  }));
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.liters,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const hasFuel = data.kpis.fills > 0;
  const exportCsv = () => {
    downloadCsv(`statistiques-carburant-${data.range.from}-${data.range.to}.csv`, [
      ["Période", "Litres", "Montant TND", "Distance km"],
      ...data.series.map((row) => [
        row.bucket,
        row.liters,
        row.amountTnd,
        row.distanceKm,
      ]),
      ["Véhicule", "Litres", "Montant TND", "Distance km", "Consommation L/100"],
      ...data.byVehicle.map((row) => [
        `${row.code ?? ""} ${row.plate ?? ""}`.trim(),
        row.liters,
        row.amountTnd,
        row.distanceKm,
        row.consumptionL100 ?? "",
      ]),
      ["Livreur", "Litres", "Montant TND", "Distance km", "Consommation L/100"],
      ...data.byDriver.map((row) => [
        row.label ?? "Non affecté",
        row.liters,
        row.amountTnd,
        row.distanceKm,
        row.consumptionL100 ?? "",
      ]),
    ]);
  };
  return (
    <div className="space-y-4">
      <APageSection
        title="Consommation de carburant"
        description="Litres et montants saisis sur la période — distance estimée d'après les relevés de compteur."
        action={
          <AButton
            type="button"
            size="sm"
            variant="outline"
            onClick={exportCsv}
          >
            Exporter CSV
          </AButton>
        }
      >
        {hasFuel ? (
          <TrendChart
            points={points}
            formatValue={(value) => formatLiters(value, locale)}
            ariaLabel="Courbe des litres de carburant par période"
            height={220}
            zones={analysis.zones}
            detail={(index) => {
              const row = data.series[index];
              if (!row) return [];
              return [
                {
                  label: "Litres",
                  value: formatLiters(row.liters, locale),
                },
                {
                  label: "Montant",
                  value: formatMoney(row.amountTnd, locale),
                },
                {
                  label: "Distance",
                  value: `${row.distanceKm.toLocaleString(undefined, { maximumFractionDigits: 0 })} km`,
                },
              ];
            }}
          />
        ) : (
          <AEmptyState
            title="Aucune saisie carburant sur la période"
            description="Enregistrez un plein depuis la fiche véhicule pour alimenter cette courbe."
          />
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <AKpiCard
            label="Litres"
            value={formatLiters(data.kpis.liters, locale)}
            delta={
              previous
                ? deltaLabel(data.kpis.liters, previous.kpis.liters, locale)
                : `${formatInt(data.kpis.fills, locale)} pleins`
            }
            deltaTone={
              previous
                ? deltaTone(data.kpis.liters, previous.kpis.liters)
                : "neutral"
            }
          />
          <AKpiCard
            label="Coût carburant"
            value={formatMoney(data.kpis.amountTnd, locale)}
            delta={
              previous
                ? deltaLabel(data.kpis.amountTnd, previous.kpis.amountTnd, locale)
                : data.kpis.pricePerLiter != null
                  ? `${data.kpis.pricePerLiter} TND/L`
                  : undefined
            }
            deltaTone={
              previous
                ? deltaTone(data.kpis.amountTnd, previous.kpis.amountTnd)
                : "neutral"
            }
          />
          <AKpiCard
            label="Distance compteur"
            value={`${data.kpis.distanceKm.toLocaleString(undefined, { maximumFractionDigits: 0 })} km`}
            delta={`${formatInt(data.kpis.fullFills, locale)} pleins complets`}
          />
          <AKpiCard
            label="Consommation"
            value={
              data.kpis.consumptionL100 != null
                ? `${data.kpis.consumptionL100} L/100`
                : "—"
            }
            delta={`${formatInt(data.kpis.partialFills, locale)} partiels`}
          />
        </div>
      </APageSection>

      <PanelEnrichment
        subject="les litres de carburant"
        points={seriesPoints}
        format={(value) => formatLiters(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        previousTotal={previous?.kpis.liters ?? null}
        notes={[
          data.kpis.consumptionL100 != null
            ? `Consommation moyenne : ${data.kpis.consumptionL100} L/100 km sur ${formatInt(data.kpis.fullFills, locale)} pleins complets.`
            : null,
        ]}
      />

      {previous ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <ComparativeKpiGrid
            title="Carburant — actuel vs précédent"
            items={[
              {
                label: "Litres",
                current: data.kpis.liters,
                reference: previous.kpis.liters,
                format: (value) => formatLiters(value, locale),
              },
              {
                label: "Coût carburant",
                current: data.kpis.amountTnd,
                reference: previous.kpis.amountTnd,
                format: (value) => formatMoney(value, locale),
                invert: true,
              },
              {
                label: "Distance compteur",
                current: data.kpis.distanceKm,
                reference: previous.kpis.distanceKm,
                format: (value) =>
                  `${value.toLocaleString(undefined, { maximumFractionDigits: 0 })} km`,
              },
              {
                label: "Pleins",
                current: data.kpis.fills,
                reference: previous.kpis.fills,
                format: (value) => formatInt(value, locale),
              },
              {
                label: "Consommation L/100",
                current: data.kpis.consumptionL100 ?? 0,
                reference: previous.kpis.consumptionL100 ?? 0,
                format: (value) =>
                  `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} L/100`,
                invert: true,
              },
            ]}
          />
          <RadarCard
            axes={[
              { label: "Litres" },
              { label: "Coût" },
              { label: "Distance" },
              { label: "Pleins" },
              { label: "Pleins complets" },
              { label: "Consommation" },
            ]}
            series={[
              {
                id: "current",
                label: "Période actuelle",
                tone: "accent",
                values: [
                  data.kpis.liters,
                  data.kpis.amountTnd,
                  data.kpis.distanceKm,
                  data.kpis.fills,
                  data.kpis.fullFills,
                  data.kpis.consumptionL100 ?? 0,
                ],
              },
              {
                id: "previous",
                label: "Période précédente",
                tone: "warning",
                values: [
                  previous.kpis.liters,
                  previous.kpis.amountTnd,
                  previous.kpis.distanceKm,
                  previous.kpis.fills,
                  previous.kpis.fullFills,
                  previous.kpis.consumptionL100 ?? 0,
                ],
              },
            ]}
            ariaLabel="Profil carburant : période actuelle comparée à la période précédente"
            title="Radar carburant"
          />
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <APageSection
          title="Par véhicule"
          description="Litres consommés sur la période."
        >
          <BarList
            ariaLabel="Litres de carburant par véhicule"
            items={data.byVehicle.slice(0, 8).map((row) => ({
              label: row.code
                ? `${row.code} · ${row.plate ?? ""}`.trim()
                : (row.plate ?? "Véhicule"),
              value: row.liters,
              hint:
                row.consumptionL100 != null
                  ? `${row.consumptionL100} L/100 · ${row.distanceKm.toLocaleString(undefined, { maximumFractionDigits: 0 })} km`
                  : undefined,
            }))}
            formatValue={(value) => formatLiters(value, locale)}
            emptyLabel="Aucune saisie carburant sur la période."
          />
        </APageSection>
        <APageSection
          title="Par livreur"
          description="Affectations véhicule–livreur actives sur la période."
        >
          <BarList
            ariaLabel="Litres de carburant par livreur"
            items={data.byDriver.slice(0, 8).map((row) => ({
              label: row.label ?? "Non affecté",
              value: row.liters,
              hint: row.matricule
                ? `${row.matricule} · ${formatInt(row.fills, locale)} pleins`
                : undefined,
            }))}
            formatValue={(value) => formatLiters(value, locale)}
            emptyLabel="Aucune saisie carburant sur la période."
          />
        </APageSection>
      </div>

      {hasFuel ? (
        <CircularKpiRow
          title="Carburant — part des pleins"
          description="Répartition des pleins saisis et volume moyen par plein."
          items={[
            {
              label: "Pleins complets",
              display: formatInt(data.kpis.fullFills, locale),
              value:
                data.kpis.fills > 0
                  ? (data.kpis.fullFills / data.kpis.fills) * 100
                  : null,
              hint: "part des pleins",
              tone: "success",
              ariaLabel: "Part des pleins complets",
            },
            {
              label: "Pleins partiels",
              display: formatInt(data.kpis.partialFills, locale),
              value:
                data.kpis.fills > 0
                  ? (data.kpis.partialFills / data.kpis.fills) * 100
                  : null,
              hint: "part des pleins",
              tone: "warning",
              ariaLabel: "Part des pleins partiels",
            },
            {
              label: "Litres par plein",
              display:
                data.kpis.fills > 0
                  ? formatLiters(data.kpis.liters / data.kpis.fills, locale)
                  : "—",
              value: null,
              hint: "volume moyen",
              tone: "accent",
              ariaLabel: "Litres moyens par plein",
            },
          ]}
        />
      ) : null}
    </div>
  );
}

function SalesPanel({
  state,
  previous,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<SalesStats>;
  previous: SalesStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  if (state.kind === "loading" || state.kind === "idle") {
    return <ASkeleton className="h-72 w-full" />;
  }
  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }
  if (state.kind === "error") {
    return <AErrorState message={state.message} retryable onRetry={onRetry} />;
  }
  const data = state.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Ventes inactif"
        description="Activez Ventes pour analyser le chiffre d'affaires, les clients et les produits."
      />
    );
  }
  const points = data.series.map((row) => ({
    label: formatBucket(row.bucket, granularity, locale),
    value: row.revenueTnd,
  }));
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.revenueTnd,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const coverage =
    data.unsold.activeProducts > 0
      ? (data.kpis.soldProducts / data.unsold.activeProducts) * 100
      : null;
  const topCustomer = data.topCustomers[0];
  const topCustomerShare =
    topCustomer && data.kpis.revenueTnd > 0
      ? (topCustomer.revenueTnd / data.kpis.revenueTnd) * 100
      : null;
  const topProduct = data.topProducts[0];
  const topProductShare =
    topProduct && data.kpis.revenueTnd > 0
      ? (topProduct.revenueTnd / data.kpis.revenueTnd) * 100
      : null;
  const exportCsv = () => {
    downloadCsv(`statistiques-ventes-${data.range.from}-${data.range.to}.csv`, [
      ["Période", "CA HT TND", "Commandes"],
      ...data.series.map((row) => [row.bucket, row.revenueTnd, row.orders]),
      ["Client", "CA HT TND", "Commandes"],
      ...data.topCustomers.map((row) => [
        row.name ?? row.code ?? row.customerId,
        row.revenueTnd,
        row.orders,
      ]),
      ["Produit", "SKU", "CA HT TND", "Quantité"],
      ...data.topProducts.map((row) => [
        row.name ?? "",
        row.sku ?? "",
        row.revenueTnd,
        row.qty,
      ]),
    ]);
  };
  return (
    <div className="space-y-4">
      <APageSection
        title="Chiffre d'affaires"
        description="Commandes confirmées — montants HT, hors taxes."
        action={
          <AButton
            type="button"
            size="sm"
            variant="outline"
            onClick={exportCsv}
          >
            Exporter CSV
          </AButton>
        }
      >
        {data.kpis.orders > 0 ? (
          <TrendChart
            points={points}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Courbe du chiffre d'affaires HT par période"
            height={220}
            zones={analysis.zones}
            detail={(index) => {
              const row = data.series[index];
              if (!row) return [];
              return [
                {
                  label: "CA HT",
                  value: formatMoney(row.revenueTnd, locale),
                },
                {
                  label: "Commandes",
                  value: formatInt(row.orders, locale),
                },
                {
                  label: "Panier moyen",
                  value:
                    row.orders > 0
                      ? formatMoney(row.revenueTnd / row.orders, locale)
                      : "—",
                },
              ];
            }}
          />
        ) : (
          <AEmptyState
            title="Aucune commande confirmée sur la période"
            description="Confirmez une commande pour alimenter les statistiques de ventes."
          />
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <AKpiCard
            label="CA HT"
            value={formatMoney(data.kpis.revenueTnd, locale)}
            delta={
              previous
                ? deltaLabel(
                    data.kpis.revenueTnd,
                    previous.kpis.revenueTnd,
                    locale,
                  )
                : undefined
            }
            deltaTone={
              previous
                ? deltaTone(data.kpis.revenueTnd, previous.kpis.revenueTnd)
                : "neutral"
            }
          />
          <AKpiCard
            label="Commandes"
            value={formatInt(data.kpis.orders, locale)}
            delta={
              previous
                ? deltaLabel(data.kpis.orders, previous.kpis.orders, locale)
                : `${formatInt(data.kpis.lines, locale)} lignes`
            }
            deltaTone={
              previous
                ? deltaTone(data.kpis.orders, previous.kpis.orders)
                : "neutral"
            }
          />
          <AKpiCard
            label="Panier moyen"
            value={formatMoney(data.kpis.avgBasketTnd, locale)}
          />
          <AKpiCard
            label="Clients actifs"
            value={formatInt(data.kpis.customers, locale)}
          />
        </div>
      </APageSection>

      <PanelEnrichment
        subject="le chiffre d'affaires HT"
        points={seriesPoints}
        format={(value) => formatMoney(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        previousTotal={previous?.kpis.revenueTnd ?? null}
        alerts={[
          data.unsold.total > 0
            ? `${formatInt(data.unsold.total, locale)} produit(s) actif(s) sans vente sur la période.`
            : null,
        ]}
      />

      {previous ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <ComparativeKpiGrid
            title="Ventes — actuel vs précédent"
            items={[
              {
                label: "CA HT",
                current: data.kpis.revenueTnd,
                reference: previous.kpis.revenueTnd,
                format: (value) => formatMoney(value, locale),
              },
              {
                label: "Commandes",
                current: data.kpis.orders,
                reference: previous.kpis.orders,
                format: (value) => formatInt(value, locale),
              },
              {
                label: "Panier moyen",
                current: data.kpis.avgBasketTnd,
                reference: previous.kpis.avgBasketTnd,
                format: (value) => formatMoney(value, locale),
              },
              {
                label: "Clients actifs",
                current: data.kpis.customers,
                reference: previous.kpis.customers,
                format: (value) => formatInt(value, locale),
              },
              {
                label: "Quantité vendue",
                current: data.kpis.qtySold,
                reference: previous.kpis.qtySold,
                format: (value) => formatQty(value, locale),
              },
            ]}
          />
          <RadarCard
            axes={[
              { label: "CA HT" },
              { label: "Commandes" },
              { label: "Panier moyen" },
              { label: "Clients" },
              { label: "Quantité" },
              { label: "Lignes" },
            ]}
            series={[
              {
                id: "current",
                label: "Période actuelle",
                tone: "accent",
                values: [
                  data.kpis.revenueTnd,
                  data.kpis.orders,
                  data.kpis.avgBasketTnd,
                  data.kpis.customers,
                  data.kpis.qtySold,
                  data.kpis.lines,
                ],
              },
              {
                id: "previous",
                label: "Période précédente",
                tone: "warning",
                values: [
                  previous.kpis.revenueTnd,
                  previous.kpis.orders,
                  previous.kpis.avgBasketTnd,
                  previous.kpis.customers,
                  previous.kpis.qtySold,
                  previous.kpis.lines,
                ],
              },
            ]}
            ariaLabel="Profil des ventes : période actuelle comparée à la période précédente"
            title="Radar des ventes"
          />
        </div>
      ) : null}

      {data.kpis.revenueTnd > 0 ? (
        <CircularKpiRow
          title="Ventes — concentration et couverture"
          description="Poids du premier client et du premier produit, part du catalogue vendue."
          items={[
            {
              label: "Top client",
              display:
                topCustomerShare != null
                  ? `${topCustomerShare.toLocaleString(locale === "it" ? "it-IT" : "fr-TN", { maximumFractionDigits: 1 })} %`
                  : "—",
              value: topCustomerShare,
              hint: topCustomer?.name ?? topCustomer?.code ?? "—",
              tone: "accent",
              ariaLabel: "Part du chiffre d'affaires du premier client",
            },
            {
              label: "Top produit",
              display:
                topProductShare != null
                  ? `${topProductShare.toLocaleString(locale === "it" ? "it-IT" : "fr-TN", { maximumFractionDigits: 1 })} %`
                  : "—",
              value: topProductShare,
              hint: topProduct?.name ?? topProduct?.sku ?? "—",
              tone: "success",
              ariaLabel: "Part du chiffre d'affaires du premier produit",
            },
            {
              label: "Couverture catalogue",
              display:
                coverage != null
                  ? `${coverage.toLocaleString(locale === "it" ? "it-IT" : "fr-TN", { maximumFractionDigits: 0 })} %`
                  : "—",
              value: coverage,
              hint: `${formatInt(data.kpis.soldProducts, locale)} / ${formatInt(data.unsold.activeProducts, locale)} produits`,
              tone:
                coverage != null && coverage >= 70
                  ? "success"
                  : coverage != null && coverage >= 40
                    ? "warning"
                    : "danger",
              ariaLabel: "Part du catalogue actif vendue sur la période",
            },
            {
              label: "Familles de clients",
              display: formatInt(data.kpis.customers, locale),
              value: null,
              hint: `${formatInt(topCustomer?.orders ?? 0, locale)} cmd top client`,
              tone: "accent",
              ariaLabel: "Nombre de clients actifs",
            },
          ]}
        />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <APageSection
          title="Meilleurs clients"
          description="Par chiffre d'affaires HT sur la période."
        >
          <BarList
            ariaLabel="Chiffre d'affaires par client"
            items={data.topCustomers.map((row) => ({
              label: row.name ?? row.code ?? "Client",
              value: row.revenueTnd,
              hint: `${formatInt(row.orders, locale)} commandes`,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            emptyLabel="Aucun client facturé sur la période."
          />
        </APageSection>
        <APageSection
          title="Répartition produits"
          description="Top 5 par chiffre d'affaires HT."
        >
          <DonutChart
            ariaLabel="Répartition du chiffre d'affaires par produit"
            items={data.topProducts.slice(0, 5).map((row) => ({
              label: row.name ?? row.sku ?? "Produit",
              value: row.revenueTnd,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            centerLabel="Top 5"
            emptyLabel="Aucun produit vendu sur la période."
          />
        </APageSection>
      </div>
    </div>
  );
}

function ProductsPanel({
  state,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<SalesStats>;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  if (state.kind === "loading" || state.kind === "idle") {
    return <ASkeleton className="h-72 w-full" />;
  }
  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }
  if (state.kind === "error") {
    return <AErrorState message={state.message} retryable onRetry={onRetry} />;
  }
  const data = state.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Ventes inactif"
        description="Activez Ventes pour suivre les produits vendus et les invendus."
      />
    );
  }
  const coverage =
    data.unsold.activeProducts > 0
      ? Math.round((data.kpis.soldProducts / data.unsold.activeProducts) * 100)
      : 0;
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.revenueTnd,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const topProductShare =
    data.topProducts[0] && data.kpis.revenueTnd > 0
      ? (data.topProducts[0].revenueTnd / data.kpis.revenueTnd) * 100
      : null;
  const exportCsv = () => {
    downloadCsv(`statistiques-produits-${data.range.from}-${data.range.to}.csv`, [
      ["Produit", "SKU", "Quantité vendue", "CA HT TND"],
      ...data.topProducts.map((row) => [
        row.name ?? "",
        row.sku ?? "",
        row.qty,
        row.revenueTnd,
      ]),
      ["Invendus", "SKU"],
      ...data.unsold.items.map((row) => [row.name, row.sku]),
    ]);
  };
  return (
    <div className="space-y-4">
      <APageSection
        title="Produits vendus"
        description="Classement par chiffre d'affaires HT sur la période."
        action={
          <AButton
            type="button"
            size="sm"
            variant="outline"
            onClick={exportCsv}
          >
            Exporter CSV
          </AButton>
        }
      >
        <BarList
          ariaLabel="Chiffre d'affaires par produit"
          items={data.topProducts.map((row) => ({
            label: row.name ?? row.sku ?? "Produit",
            value: row.revenueTnd,
            hint: `${formatQty(row.qty, locale)} vendus`,
          }))}
          formatValue={(value) => formatMoney(value, locale)}
          emptyLabel="Aucun produit vendu sur la période."
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <AKpiCard
            label="Produits vendus"
            value={formatInt(data.kpis.soldProducts, locale)}
            delta={`sur ${formatInt(data.unsold.activeProducts, locale)} actifs`}
          />
          <AKpiCard
            label="Unités vendues"
            value={formatQty(data.kpis.qtySold, locale)}
          />
          <AKpiCard
            label="Invendus"
            value={formatInt(data.unsold.total, locale)}
            deltaTone={data.unsold.total > 0 ? "warning" : "success"}
          />
          <AKpiCard label="Couverture catalogue" value={`${coverage} %`} />
        </div>
      </APageSection>

      <PanelEnrichment
        subject="le chiffre d'affaires HT des produits"
        points={seriesPoints}
        format={(value) => formatMoney(value, locale)}
        bucketLabel={(bucket) =>
          formatBucket(bucket, granularity, locale)
        }
        granularity={granularity}
        analysis={analysis}
        stats={[
          {
            label: "Produits vendus",
            value: `${formatInt(data.kpis.soldProducts, locale)} / ${formatInt(data.unsold.activeProducts, locale)}`,
            hint: "actifs vendus",
          },
          {
            label: "Top produit",
            value:
              topProductShare != null
                ? `${topProductShare.toLocaleString(undefined, { maximumFractionDigits: 1 })} %`
                : "—",
            hint: data.topProducts[0]?.name ?? data.topProducts[0]?.sku ?? "—",
            tone: "success",
          },
        ]}
        alerts={[
          data.unsold.total > 0
            ? `${formatInt(data.unsold.total, locale)} produit(s) sans aucune vente sur la période.`
            : null,
        ]}
      />

      <APageSection
        title="Invendus"
        description="Produits actifs du catalogue sans aucune vente sur la période."
      >
        {data.unsold.total === 0 ? (
          <AEmptyState
            title="Tout le catalogue a tourné"
            description="Aucun produit actif sans vente sur la période sélectionnée."
          />
        ) : (
          <>
            <p className="mb-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
              {formatInt(data.unsold.total, locale)} produit(s) sans vente
              {data.unsold.total > data.unsold.items.length
                ? ` — ${formatInt(data.unsold.items.length, locale)} premiers affichés`
                : ""}
              .
            </p>
            <ASoftTable>
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>SKU</ASoftTh>
                  <ASoftTh>Produit</ASoftTh>
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {data.unsold.items.map((item) => (
                  <ASoftTr key={item.productId}>
                    <ASoftTd className="a-mono text-[length:var(--a-text-xs)]">
                      {item.sku}
                    </ASoftTd>
                    <ASoftTd>{item.name}</ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          </>
        )}
      </APageSection>
    </div>
  );
}

const ABSENCE_TYPE_LABELS: Record<string, string> = {
  PAID: "Congés payés",
  UNPAID: "Absences non payées",
  OTHER: "Autres absences",
};

function HrPanel({
  state,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<HrStats>;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  if (state.kind === "loading" || state.kind === "idle") {
    return <ASkeleton className="h-72 w-full" />;
  }
  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }
  if (state.kind === "error") {
    return <AErrorState message={state.message} retryable onRetry={onRetry} />;
  }
  const data = state.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module RH inactif"
        description={
          data.note ??
          "Activez RH pour suivre l'effectif, la masse salariale, les charges et les absences."
        }
      />
    );
  }
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.netPayTnd,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const hasPayroll = data.kpis.bulletins > 0;
  const share = (value: number, base: number): number | null =>
    base > 0 ? (value / base) * 100 : null;
  const totalWorkforce = data.kpis.headcount + data.kpis.leftCount;
  const exportCsv = () => {
    downloadCsv(`statistiques-rh-${data.range.from}-${data.range.to}.csv`, [
      ["Période", "Masse nette TND", "Bulletins", "Jours d'absence"],
      ...data.series.map((row) => [
        row.bucket,
        row.netPayTnd,
        row.bulletins,
        row.absenceDays,
      ]),
      ["Département", "Effectif", "Masse nette TND"],
      ...data.byDepartment.map((row) => [
        row.department,
        row.headcount,
        row.netPayTnd,
      ]),
      ["Type d'absence", "Nombre", "Jours"],
      ...data.byAbsenceType.map((row) => [row.type, row.count, row.days]),
    ]);
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Effectif actif"
          value={formatInt(data.kpis.headcount, locale)}
          delta={`${formatInt(data.kpis.departments, locale)} département(s) · ${formatInt(data.kpis.leftCount, locale)} départ(s)`}
        />
        <AKpiCard
          label="Masse salariale nette"
          value={formatMoney(data.kpis.payrollNetTnd, locale)}
          delta={`${formatInt(data.kpis.bulletins, locale)} bulletin(s) · brut ${formatMoney(data.kpis.payrollGrossTnd, locale)}`}
        />
        <AKpiCard
          label="Charges sociales (CNSS)"
          value={formatMoney(data.kpis.cnssTnd, locale)}
          delta={`IRPP ${formatMoney(data.kpis.irppTnd, locale)}`}
        />
        <AKpiCard
          label="Absences"
          value={formatInt(data.kpis.absences, locale)}
          delta={`${formatQty(data.kpis.absenceDays, locale)} jour(s) d'absence`}
          deltaTone={data.kpis.absenceDays > 0 ? "warning" : "success"}
        />
      </div>

      <AnalyticsSection
        title="Masse salariale nette par période"
        description="Salaires nets payés (ou nets dus à défaut) des bulletins dont la période tombe dans la fenêtre sélectionnée."
        action={
          <AButton
            type="button"
            size="sm"
            variant="outline"
            onClick={exportCsv}
          >
            Exporter CSV
          </AButton>
        }
      >
        {hasPayroll ? (
          <TrendChart
            points={seriesPoints.map((point) => ({
              label: bucketLabel(point.bucket),
              value: point.value,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Masse salariale nette par période"
            height={220}
            zones={analysis.zones}
            detail={(index) => {
              const row = data.series[index];
              if (!row) return [];
              return [
                {
                  label: "Masse nette",
                  value: formatMoney(row.netPayTnd, locale),
                },
                {
                  label: "Bulletins",
                  value: formatInt(row.bulletins, locale),
                },
                {
                  label: "Jours d'absence",
                  value: formatQty(row.absenceDays, locale),
                },
              ];
            }}
          />
        ) : (
          <AEmptyState
            title="Aucun bulletin sur la période"
            description="Générez des bulletins de paie dans le module RH pour alimenter cette courbe."
          />
        )}
      </AnalyticsSection>

      <PanelEnrichment
        subject="la masse salariale nette"
        points={seriesPoints}
        format={(value) => formatMoney(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        alerts={[
          data.kpis.absenceDays > 0
            ? `${formatQty(data.kpis.absenceDays, locale)} jour(s) d'absence approuvée sur la période.`
            : null,
          data.kpis.advanceTnd > 0
            ? `Avances déduites : ${formatMoney(data.kpis.advanceTnd, locale)}.`
            : null,
        ]}
        notes={[data.note]}
      />

      {hasPayroll ? (
        <AnalyticsSection
          title="Bulletins et absences par période"
          description="Nombre de bulletins émis et jours d'absence approuvés — même granularité que la courbe."
        >
          <ColumnChart
            points={data.series.map((row) => ({
              label: bucketLabel(row.bucket),
              value: row.bulletins,
              hint: `${formatQty(row.absenceDays, locale)} jour(s) d'absence`,
            }))}
            formatValue={(value) => formatInt(value, locale)}
            ariaLabel="Bulletins de paie par période"
            height={150}
            emptyLabel="Aucun bulletin sur la période."
          />
        </AnalyticsSection>
      ) : null}

      <CircularKpiRow
        title="RH — parts et taux"
        description="Poids des charges, de l'IRPP et des avances dans la masse brute ; stabilité de l'effectif."
        items={[
          {
            label: "Net / brut",
            display: formatPct(share(data.kpis.payrollNetTnd, data.kpis.payrollGrossTnd), locale),
            value: share(data.kpis.payrollNetTnd, data.kpis.payrollGrossTnd),
            hint: "part du net dans le brut",
            tone: "accent",
            ariaLabel: "Part de la masse nette dans la masse brute",
          },
          {
            label: "CNSS / brut",
            display: formatPct(share(data.kpis.cnssTnd, data.kpis.payrollGrossTnd), locale),
            value: share(data.kpis.cnssTnd, data.kpis.payrollGrossTnd),
            hint: "charges sociales",
            tone: "warning",
            ariaLabel: "Part des charges sociales dans la masse brute",
          },
          {
            label: "IRPP / brut",
            display: formatPct(share(data.kpis.irppTnd, data.kpis.payrollGrossTnd), locale),
            value: share(data.kpis.irppTnd, data.kpis.payrollGrossTnd),
            hint: "impôt retenu",
            tone: "success",
            ariaLabel: "Part de l'IRPP dans la masse brute",
          },
          {
            label: "Avances / brut",
            display: formatPct(share(data.kpis.advanceTnd, data.kpis.payrollGrossTnd), locale),
            value: share(data.kpis.advanceTnd, data.kpis.payrollGrossTnd),
            hint: "avances déduites",
            tone: "danger",
            ariaLabel: "Part des avances dans la masse brute",
          },
          {
            label: "Effectif actif",
            display: formatInt(data.kpis.headcount, locale),
            value: share(data.kpis.headcount, totalWorkforce),
            hint: `${formatInt(data.kpis.leftCount, locale)} départ(s)`,
            tone: "accent",
            ariaLabel: "Part de l'effectif actif dans l'effectif total",
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <RadarCard
          title="Radar RH"
          description="Profil du mois / de la période : effectif, paie, charges et absences (échelle propre par axe)."
          axes={[
            { label: "Effectif" },
            { label: "Bulletins" },
            { label: "Masse nette" },
            { label: "CNSS" },
            { label: "IRPP" },
            { label: "Jours absence" },
          ]}
          series={[
            {
              id: "hr",
              label: "Période sélectionnée",
              tone: "accent",
              values: [
                data.kpis.headcount,
                data.kpis.bulletins,
                data.kpis.payrollNetTnd,
                data.kpis.cnssTnd,
                data.kpis.irppTnd,
                data.kpis.absenceDays,
              ],
            },
          ]}
          ariaLabel="Profil RH : effectif, paie, charges et absences"
          formatValue={(value) => formatQty(value, locale)}
        />
        <AnalyticsSection
          title="Par département"
          description="Effectif actif et masse salariale nette par département."
        >
          <BarList
            ariaLabel="Masse salariale nette par département"
            items={data.byDepartment.map((row) => ({
              label: row.department,
              value: row.netPayTnd,
              hint: `${formatInt(row.headcount, locale)} actif(s)`,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            emptyLabel="Aucun département renseigné."
          />
        </AnalyticsSection>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection
          title="Absences par type"
          description="Absences approuvées dont le début tombe dans la période."
        >
          <DonutChart
            ariaLabel="Répartition des jours d'absence par type"
            items={data.byAbsenceType.map((row) => ({
              label: ABSENCE_TYPE_LABELS[row.type] ?? row.type,
              value: row.days,
            }))}
            formatValue={(value) => formatQty(value, locale)}
            centerLabel="Jours"
            emptyLabel="Aucune absence approuvée sur la période."
          />
        </AnalyticsSection>
        <AnalyticsSection
          title="Détail des absences"
          description="Nombre d'absences et jours cumulés par type."
        >
          {data.byAbsenceType.length === 0 ? (
            <AEmptyState
              title="Aucune absence"
              description="Aucune absence approuvée sur la période."
            />
          ) : (
            <ASoftTable>
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>Type</ASoftTh>
                  <ASoftTh className="text-right">Absences</ASoftTh>
                  <ASoftTh className="text-right">Jours</ASoftTh>
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {data.byAbsenceType.map((row) => (
                  <ASoftTr key={row.type}>
                    <ASoftTd>
                      {ABSENCE_TYPE_LABELS[row.type] ?? row.type}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular text-right">
                      {formatInt(row.count, locale)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular text-right">
                      {formatQty(row.days, locale)}
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )}
        </AnalyticsSection>
      </div>

      {data.note ? (
        <p className="text-[11px] text-a-fg-subtle">{data.note}</p>
      ) : null}
    </div>
  );
}

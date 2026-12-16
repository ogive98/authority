/** Client helpers for Analytics light (`/api/v1/analytics`). */

export type AnalyticsSummary = {
  asOf: string;
  currency: "TND";
  modules: {
    sales: boolean;
    finance: boolean;
    inventory: boolean;
    delivery: boolean;
  };
  sales: { draftCount: number; confirmedCount: number } | null;
  finance: {
    openCount: number;
    overdueCount: number;
    outstandingOpen: string;
  } | null;
  inventory: {
    balanceLines: number;
    positiveAvailableLines: number;
    openLots: number;
  } | null;
  delivery: {
    readyCount: number;
    assignedCount: number;
    outCount: number;
  } | null;
  note: string;
};

type ApiFail = { ok: false; status: number; message: string };
type ApiOk<T> = { ok: true; data: T };

export type AnalyticsLoadState<T> =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; data: T }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

export type AnalyticsGranularity = "day" | "week" | "month";

export type AnalyticsRange = {
  from: string;
  to: string;
  granularity: AnalyticsGranularity;
};

/** Additive summary computed server-side from the series (optional). */
export type SeriesInsights = {
  points: number;
  activePoints: number;
  total: number;
  average: number;
  peak: { bucket: string; value: number; index: number } | null;
  trough: { bucket: string; value: number; index: number } | null;
  trendPct: number | null;
  zones: {
    kind: "peak" | "trough";
    fromBucket: string;
    toBucket: string;
    fromIndex: number;
    toIndex: number;
  }[];
};

export type AnalyticsFilters = {
  asOf: string;
  range: AnalyticsRange;
  modules: {
    sales: boolean;
    fleet: boolean;
    finance: boolean;
    inventory: boolean;
    delivery: boolean;
    procurement: boolean;
  };
  vehicles: { id: string; code: string; plate: string; status: string }[];
  drivers: { id: string; name: string; matricule: string }[];
  customers: { id: string; code: string; name: string }[];
  suppliers: { id: string; code: string; name: string }[];
  productTypes: { key: string; label: string }[];
  products: { id: string; sku: string; name: string }[];
};

export type FuelStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    liters: number;
    amountTnd: number;
    distanceKm: number;
    consumptionL100: number | null;
    pricePerLiter: number | null;
    fills: number;
    fullFills: number;
    partialFills: number;
  };
  series: {
    bucket: string;
    liters: number;
    amountTnd: number;
    distanceKm: number;
  }[];
  byVehicle: {
    vehicleId: string;
    code: string | null;
    plate: string | null;
    liters: number;
    amountTnd: number;
    distanceKm: number;
    consumptionL100: number | null;
    fills: number;
  }[];
  byDriver: {
    driverId: string | null;
    label: string | null;
    matricule: string | null;
    liters: number;
    amountTnd: number;
    distanceKm: number;
    consumptionL100: number | null;
    fills: number;
  }[];
};

export type SalesStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    revenueTnd: number;
    orders: number;
    avgBasketTnd: number;
    customers: number;
    qtySold: number;
    lines: number;
    soldProducts: number;
  };
  series: { bucket: string; revenueTnd: number; orders: number }[];
  topCustomers: {
    customerId: string;
    code: string | null;
    name: string | null;
    revenueTnd: number;
    orders: number;
  }[];
  topProducts: {
    productId: string;
    sku: string | null;
    name: string | null;
    qty: number;
    revenueTnd: number;
    lines: number;
  }[];
  unsold: {
    activeProducts: number;
    total: number;
    items: { productId: string; sku: string; name: string }[];
  };
};

export type OrderStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  bandPct: number;
  kpis: {
    orders: number;
    lines: number;
    qty: number;
    amountTnd: number;
    avgBasketTnd: number;
    customers: number;
    products: number;
    avgLinesPerOrder: number;
    cancelled: number;
    cancelRate: number | null;
  };
  series: { bucket: string; orders: number; amountTnd: number }[];
  previousSeries: { bucket: string; orders: number; amountTnd: number }[];
  previous: {
    orders: number;
    lines: number;
    qty: number;
    amountTnd: number;
    avgBasketTnd: number;
    customers: number;
  };
  thresholds: {
    key: "orders" | "amountTnd" | "qty" | "avgBasketTnd";
    current: number;
    previous: number;
    deltaPct: number | null;
    status: "above" | "within" | "below";
  }[];
  peak: {
    bucket: string | null;
    orders: number;
    amountTnd: number;
    weekday: number | null;
    hour: number | null;
    heatCount: number;
  };
  byProduct: {
    productId: string;
    sku: string | null;
    name: string | null;
    qty: number;
    amountTnd: number;
    lines: number;
    share: number;
  }[];
  byCustomer: {
    customerId: string;
    code: string | null;
    name: string | null;
    orders: number;
    amountTnd: number;
    qty: number | null;
    avgBasketTnd: number;
    share: number;
  }[];
  byWeekday: { weekday: number; orders: number; amountTnd: number }[];
  heatmap: { weekday: number; hour: number; count: number }[];
  quotes: {
    total: number;
    accepted: number;
    converted: number;
    conversionRate: number | null;
  };
  catalogue: {
    activeProducts: number;
    orderedProducts: number;
    coverage: number | null;
  };
};

export type FinanceStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    openCount: number;
    outstandingTnd: number;
    overdueCount: number;
    overdueTnd: number;
    dueSoonTnd: number;
    collectedTnd: number;
    paymentCount: number;
    allocatedTnd: number;
    allocationRate: number | null;
  };
  aging: {
    key: "notDue" | "d1_30" | "d31_60" | "d61_90" | "d90plus";
    amountTnd: number;
    count: number;
  }[];
  series: { bucket: string; collectedTnd: number; payments: number }[];
  byMethod: { method: string; amountTnd: number; count: number }[];
  topDebtors: {
    customerId: string;
    code: string | null;
    name: string | null;
    outstandingTnd: number;
    overdueTnd: number;
    openCount: number;
  }[];
};

export type InventoryStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    onHandQty: number;
    reservedQty: number;
    availableQty: number;
    balanceLines: number;
    openLots: number;
    issuesQty: number;
    coverageDays: number | null;
    dlc7Qty: number;
    dlc30Qty: number;
    dormantCount: number;
  };
  series: { bucket: string; issuesQty: number; adjustNet: number }[];
  byWarehouse: {
    warehouseId: string;
    code: string;
    name: string;
    onHandQty: number;
    availableQty: number;
    lots: number;
  }[];
  byProduct: {
    productId: string;
    sku: string;
    name: string;
    typeKey: string;
    typeLabel: string | null;
    onHandQty: number;
    issuesQty: number;
    coverageDays: number | null;
  }[];
  dlcRisk: {
    lotId: string;
    lotCode: string;
    productId: string;
    sku: string;
    name: string;
    dlc: string;
    daysLeft: number;
    qtyOnHand: number;
  }[];
  dormant: {
    productId: string;
    sku: string;
    name: string;
    onHandQty: number;
    lastMovementAt: string | null;
  }[];
};

export type DeliveryStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    shipments: number;
    delivered: number;
    failed: number;
    inProgress: number;
    amountDeliveredTnd: number;
    onTimeRate: number | null;
    avgPrepHours: number | null;
    avgDeliveryHours: number | null;
  };
  series: { bucket: string; created: number; delivered: number; failed: number }[];
  byStatus: { status: string; count: number }[];
  byDriver: {
    driverLabel: string | null;
    shipments: number;
    delivered: number;
    failed: number;
    amountTnd: number;
    avgDeliveryHours: number | null;
  }[];
  heatmap: { weekday: number; hour: number; count: number }[];
};

export type ProcurementStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    poCount: number;
    orderedTnd: number;
    receivedTnd: number;
    lateCount: number;
    openCount: number;
    avgLeadDays: number | null;
  };
  series: { bucket: string; orderedTnd: number; poCount: number }[];
  byStatus: { status: string; count: number; amountTnd: number }[];
  topSuppliers: {
    supplierId: string;
    code: string;
    name: string;
    orderedTnd: number;
    poCount: number;
    lateCount: number;
    avgLeadDays: number | null;
  }[];
  topFamilies: {
    typeKey: string;
    typeLabel: string | null;
    orderedTnd: number;
    qty: number;
  }[];
  lateOrders: {
    poId: string;
    number: string;
    supplierName: string;
    expectedDate: string;
    daysLate: number;
    amountTnd: number;
  }[];
};

export type MaterialsStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    consumedQty: number;
    materialsUsed: number;
    movements: number;
    avgPerDay: number;
    topMaterial: string | null;
    topMaterialQty: number;
    topFamily: string | null;
  };
  series: { bucket: string; qty: number; movements: number }[];
  byMaterial: {
    productId: string;
    sku: string;
    name: string;
    typeKey: string;
    typeLabel: string | null;
    uom: string;
    qty: number;
    movements: number;
  }[];
  byFamily: { typeKey: string; typeLabel: string | null; qty: number }[];
  heatmap: { weekday: number; hour: number; count: number }[];
};

export type LabelStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    copies: number;
    jobs: number;
    reprints: number;
    queued: number;
    failed: number;
    templates: number;
  };
  series: { bucket: string; copies: number; jobs: number }[];
  byTemplate: {
    templateId: string;
    name: string;
    copies: number;
    jobs: number;
  }[];
  byStatus: { status: string; count: number }[];
};

export type BilanStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    revenueBrutTtc: number;
    revenueNetHt: number;
    revenueTva: number;
    expensesBrutTtc: number;
    expensesNetHt: number;
    expensesTva: number;
    resultBrut: number;
    resultNet: number;
    marginPct: number | null;
    invoices: number;
    expenseDocs: number;
  };
  tva: { collected: number; deductible: number; balance: number };
  series: {
    bucket: string;
    revenueBrutTtc: number;
    revenueNetHt: number;
    revenueTva: number;
    expensesBrutTtc: number;
    expensesNetHt: number;
    expensesTva: number;
    resultBrut: number;
    resultNet: number;
  }[];
  byExpenseCategory: {
    category: string;
    amountTnd: number;
    count: number;
  }[];
  byFamily: {
    typeKey: string;
    typeLabel: string | null;
    amountTnd: number;
    qty: number;
    lines: number;
  }[];
  bySupplier: {
    supplierId: string | null;
    name: string | null;
    amountTnd: number;
    count: number;
  }[];
  note: string;
};

export type AnalyticsOverview = {
  asOf: string;
  currency: "TND";
  windowDays: number;
  modules: {
    sales: boolean;
    fleet: boolean;
    finance: boolean;
    inventory: boolean;
    delivery: boolean;
  };
  sales: {
    confirmed: number;
    revenueTnd: number;
    avgBasketTnd: number;
    series: number[];
  } | null;
  fleet: {
    liters: number;
    amountTnd: number;
    distanceKm: number;
    consumptionL100: number | null;
    series: number[];
  } | null;
  finance: {
    openCount: number;
    overdueCount: number;
    outstandingOpen: string;
  } | null;
  inventory: {
    balanceLines: number;
    positiveAvailableLines: number;
    openLots: number;
  } | null;
  delivery: {
    readyCount: number;
    assignedCount: number;
    outCount: number;
  } | null;
};

export type PaymentsStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    totalTnd: number;
    count: number;
    avgTicketTnd: number | null;
    cashSharePct: number;
    chequeSharePct: number;
    transferSharePct: number;
    apTotalTnd: number;
    apCount: number;
  };
  byMethod: {
    method: string;
    label: string;
    count: number;
    amountTnd: number;
    sharePct: number;
  }[];
  series: {
    bucket: string;
    totalTnd: number;
    cashTnd: number;
    chequeTnd: number;
    transferTnd: number;
    cardTnd: number;
    otherTnd: number;
  }[];
  topCustomers: {
    customerId: string;
    name: string;
    amountTnd: number;
    count: number;
  }[];
};

export type CustomerProductStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  kpis: {
    amountTnd: number;
    qty: number;
    lines: number;
    customers: number;
    products: number;
  };
  rows: {
    customerId: string;
    customerName: string;
    productId: string;
    productSku: string | null;
    productName: string;
    qty: number;
    amountTnd: number;
    lines: number;
    avgUnitPrice: number | null;
  }[];
  topProducts: {
    productId: string;
    sku: string | null;
    name: string;
    qty: number;
    amountTnd: number;
  }[];
  topCustomers: {
    customerId: string;
    name: string;
    qty: number;
    amountTnd: number;
  }[];
};

export type ConsumablesStats = {
  available: boolean;
  configured: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    products: number;
    orders: number;
    orderedTnd: number;
    receivedTnd: number;
    receivedQty: number;
  };
  series: { bucket: string; orderedTnd: number; receivedQty: number }[];
  byProduct: {
    productId: string;
    sku: string | null;
    name: string;
    orderedQty: number;
    orderedTnd: number;
    receivedQty: number;
    receivedTnd: number;
    orders: number;
  }[];
  config: {
    productIds: string[];
    products: { id: string; sku: string; name: string }[];
  };
};

export type HrStats = {
  available: boolean;
  asOf: string;
  currency: "TND";
  range: AnalyticsRange;
  insights?: SeriesInsights;
  kpis: {
    headcount: number;
    leftCount: number;
    departments: number;
    bulletins: number;
    payrollGrossTnd: number;
    payrollNetTnd: number;
    cnssTnd: number;
    irppTnd: number;
    advanceTnd: number;
    absences: number;
    absenceDays: number;
  };
  series: {
    bucket: string;
    netPayTnd: number;
    bulletins: number;
    absenceDays: number;
  }[];
  byDepartment: {
    department: string;
    headcount: number;
    netPayTnd: number;
  }[];
  byAbsenceType: {
    type: string;
    count: number;
    days: number;
  }[];
  note?: string;
};

export type AnalyticsQuery = {
  from?: string;
  to?: string;
  granularity?: AnalyticsGranularity;
  vehicleId?: string;
  driverId?: string;
  customerId?: string;
  supplierId?: string;
  productTypeKey?: string;
  productId?: string;
  method?: string;
};

async function parseError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string | string[]; code?: string };
    if (typeof body.message === "string") return body.message;
    if (Array.isArray(body.message)) return body.message.join(", ");
    if (body.code) return body.code;
  } catch {
    /* ignore */
  }
  return res.statusText || "Erreur réseau";
}

function withQuery(path: string, query: AnalyticsQuery = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  const suffix = params.toString();
  return suffix ? `${path}?${suffix}` : path;
}

async function getJson<T>(path: string): Promise<ApiOk<T> | ApiFail> {
  const res = await fetch(path, { credentials: "include" });
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as T };
}

export function fetchAnalyticsFilters(): Promise<
  ApiOk<AnalyticsFilters> | ApiFail
> {
  return getJson<AnalyticsFilters>("/api/v1/analytics/filters");
}

export function fetchFuelStats(
  query: AnalyticsQuery,
): Promise<ApiOk<FuelStats> | ApiFail> {
  return getJson<FuelStats>(withQuery("/api/v1/analytics/fuel", query));
}

export function fetchSalesStats(
  query: AnalyticsQuery,
): Promise<ApiOk<SalesStats> | ApiFail> {
  return getJson<SalesStats>(withQuery("/api/v1/analytics/sales", query));
}

export function fetchFinanceStats(
  query: AnalyticsQuery,
): Promise<ApiOk<FinanceStats> | ApiFail> {
  return getJson<FinanceStats>(withQuery("/api/v1/analytics/finance", query));
}

export function fetchOrderStats(
  query: AnalyticsQuery,
): Promise<ApiOk<OrderStats> | ApiFail> {
  return getJson<OrderStats>(withQuery("/api/v1/analytics/orders", query));
}

export function fetchInventoryStats(
  query: AnalyticsQuery,
): Promise<ApiOk<InventoryStats> | ApiFail> {
  return getJson<InventoryStats>(
    withQuery("/api/v1/analytics/inventory", query),
  );
}

export function fetchDeliveryStats(
  query: AnalyticsQuery,
): Promise<ApiOk<DeliveryStats> | ApiFail> {
  return getJson<DeliveryStats>(withQuery("/api/v1/analytics/delivery", query));
}

export function fetchProcurementStats(
  query: AnalyticsQuery,
): Promise<ApiOk<ProcurementStats> | ApiFail> {
  return getJson<ProcurementStats>(
    withQuery("/api/v1/analytics/procurement", query),
  );
}

export function fetchMaterialsStats(
  query: AnalyticsQuery,
): Promise<ApiOk<MaterialsStats> | ApiFail> {
  return getJson<MaterialsStats>(
    withQuery("/api/v1/analytics/materials", query),
  );
}

export function fetchLabelStats(
  query: AnalyticsQuery,
): Promise<ApiOk<LabelStats> | ApiFail> {
  return getJson<LabelStats>(withQuery("/api/v1/analytics/labels", query));
}

export function fetchBilanStats(
  query: AnalyticsQuery,
): Promise<ApiOk<BilanStats> | ApiFail> {
  return getJson<BilanStats>(withQuery("/api/v1/analytics/bilan", query));
}

export function fetchPaymentsStats(
  query: AnalyticsQuery,
): Promise<ApiOk<PaymentsStats> | ApiFail> {
  return getJson<PaymentsStats>(
    withQuery("/api/v1/analytics/payments", query),
  );
}

export function fetchHrStats(
  query: AnalyticsQuery,
): Promise<ApiOk<HrStats> | ApiFail> {
  return getJson<HrStats>(withQuery("/api/v1/analytics/hr", query));
}

export function fetchCustomerProductStats(
  query: AnalyticsQuery,
): Promise<ApiOk<CustomerProductStats> | ApiFail> {
  return getJson<CustomerProductStats>(
    withQuery("/api/v1/analytics/customer-products", query),
  );
}

export function fetchConsumablesStats(
  query: AnalyticsQuery,
): Promise<ApiOk<ConsumablesStats> | ApiFail> {
  return getJson<ConsumablesStats>(
    withQuery("/api/v1/analytics/consumables", query),
  );
}

export async function saveConsumablesConfig(
  productIds: string[],
): Promise<ApiOk<{ productIds: string[] }> | ApiFail> {
  const res = await fetch("/api/v1/analytics/consumables/config", {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productIds }),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as { productIds: string[] } };
}

export function fetchAnalyticsOverview(): Promise<
  ApiOk<AnalyticsOverview> | ApiFail
> {
  return getJson<AnalyticsOverview>("/api/v1/analytics/overview");
}

export async function fetchAnalyticsSummary(): Promise<
  ApiOk<AnalyticsSummary> | ApiFail
> {
  return getJson<AnalyticsSummary>("/api/v1/analytics/summary");
}

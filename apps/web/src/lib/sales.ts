export type SalesOrderStatus = "DRAFT" | "CONFIRMED" | "CANCELLED";

export type SalesFulfillmentStatus = "NONE" | "PARTIAL" | "FULL";

export type SalesOrderLine = {
  id: string;
  lineNo: number;
  productId: string;
  productSku: string | null;
  productName: string | null;
  qty: string;
  unitPrice: string;
  discountPct: string;
  lineTotal: string;
  deliveredQty?: string;
  remainingQty?: string;
};

export type SalesOrder = {
  id: string;
  companyId: string;
  number: string;
  customerId: string;
  customerCode: string | null;
  customerName: string | null;
  warehouseId: string;
  warehouseCode: string | null;
  status: SalesOrderStatus;
  fulfillmentStatus?: SalesFulfillmentStatus;
  requestedDate: string | null;
  currency: string;
  notes: string | null;
  preferredDriver: string | null;
  /** D333 — livreur réel (employé) quand la fiche client en définit un. */
  preferredDriverId?: string | null;
  /** D333 — confirmée malgré rupture de stock (workflow toujours OK). */
  stockShortage?: boolean;
  /** D333 — facture brouillon liée (détail / confirm uniquement). */
  invoice?: { id: string; number: string; status: string } | null;
  amountTotal: string;
  version: number;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  lines: SalesOrderLine[];
};

export type SalesOrderListResponse = {
  items: SalesOrder[];
  nextCursor: string | null;
};

export type SalesLineInput = {
  productId: string;
  qty: number;
  unitPrice: number;
  discountPct?: number;
};

export type CreateSalesOrderBody = {
  customerId: string;
  warehouseId: string;
  requestedDate?: string;
  notes?: string;
  preferredDriver?: string;
  /** D333 — livreur réel (employé) ; si absent, déduit client/zone côté API. */
  preferredDriverId?: string;
  lines: SalesLineInput[];
  confirmAfter?: boolean;
};

export type SalesIntakeSettings = {
  reserveOnConfirm: boolean;
  autoConfirmOnCreate: boolean;
  requireRequestedDate: boolean;
  allowManualPrice: boolean;
  defaultCurrency: string;
};

export const STATUS_LABELS: Record<SalesOrderStatus, string> = {
  DRAFT: "Brouillon",
  CONFIRMED: "Confirmée",
  CANCELLED: "Annulée",
};

type ApiFail = { ok: false; status: number; code?: string; message: string };

async function parseFail(res: Response): Promise<ApiFail> {
  const body = (await res.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
  };
  return {
    ok: false,
    status: res.status,
    code: body.code,
    message: body.message ?? `HTTP ${res.status}`,
  };
}

export async function fetchIntakeSettings(): Promise<
  { ok: true; data: SalesIntakeSettings } | ApiFail
> {
  try {
    const res = await fetch("/api/v1/sales/intake-settings", {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as SalesIntakeSettings };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function fetchSalesOrders(opts?: {
  q?: string;
  status?: SalesOrderStatus | "";
  customerId?: string;
}): Promise<{ ok: true; data: SalesOrderListResponse } | ApiFail> {
  try {
    const params = new URLSearchParams();
    if (opts?.q?.trim()) params.set("q", opts.q.trim());
    if (opts?.status) params.set("status", opts.status);
    if (opts?.customerId) params.set("customerId", opts.customerId);
    const qs = params.toString();
    const res = await fetch(
      qs ? `/api/v1/sales/orders?${qs}` : "/api/v1/sales/orders",
      {
        credentials: "include",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as SalesOrderListResponse };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function fetchSalesOrder(
  id: string,
): Promise<{ ok: true; data: SalesOrder } | ApiFail> {
  try {
    const res = await fetch(`/api/v1/sales/orders/${encodeURIComponent(id)}`, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as SalesOrder };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export type UpdateSalesOrderBody = {
  version: number;
  customerId?: string;
  warehouseId?: string;
  requestedDate?: string | null;
  notes?: string | null;
  preferredDriver?: string | null;
  /** D333 — livreur réel (employé). */
  preferredDriverId?: string | null;
  lines?: SalesLineInput[];
};

export async function updateSalesOrder(
  id: string,
  body: UpdateSalesOrderBody,
): Promise<{ ok: true; data: SalesOrder } | ApiFail> {
  try {
    const res = await fetch(`/api/v1/sales/orders/${encodeURIComponent(id)}`, {
      method: "PATCH",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as SalesOrder };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function createSalesOrder(
  body: CreateSalesOrderBody,
): Promise<{ ok: true; data: SalesOrder } | ApiFail> {
  try {
    const res = await fetch("/api/v1/sales/orders", {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as SalesOrder };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function confirmSalesOrder(
  id: string,
): Promise<{ ok: true; data: SalesOrder } | ApiFail> {
  try {
    const res = await fetch(`/api/v1/sales/orders/${id}/confirm`, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as SalesOrder };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function cancelSalesOrder(
  id: string,
): Promise<{ ok: true; data: SalesOrder } | ApiFail> {
  try {
    const res = await fetch(`/api/v1/sales/orders/${id}/cancel`, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as SalesOrder };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export type CustomerOption = {
  id: string;
  code: string;
  legalName: string;
  nickname: string | null;
  status: string;
};

export async function searchCustomers(q: string): Promise<
  { ok: true; items: CustomerOption[] } | ApiFail
> {
  try {
    const url = q.trim()
      ? `/api/v1/customers?q=${encodeURIComponent(q.trim())}&limit=20`
      : "/api/v1/customers?limit=20";
    const res = await fetch(url, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseFail(res);
    const data = (await res.json()) as {
      items: Array<{
        id: string;
        code: string;
        legalName: string;
        nickname?: string | null;
        status: string;
      }>;
    };
    return {
      ok: true,
      items: data.items
        .filter((c) => c.status === "ACTIVE")
        .map((c) => ({
          id: c.id,
          code: c.code,
          legalName: c.legalName,
          nickname: c.nickname ?? null,
          status: c.status,
        })),
    };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function searchProducts(q: string): Promise<
  | {
      ok: true;
      items: Array<{ id: string; sku: string; name: string; status: string }>;
    }
  | ApiFail
> {
  try {
    const url = q.trim()
      ? `/api/v1/products?q=${encodeURIComponent(q.trim())}&limit=20`
      : "/api/v1/products?limit=20";
    const res = await fetch(url, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseFail(res);
    const data = (await res.json()) as {
      items: Array<{ id: string; sku: string; name: string; status: string }>;
    };
    return {
      ok: true,
      items: data.items.filter(
        (p) => p.status === "ACTIVE" || p.status === "DRAFT",
      ),
    };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

/** D333 — livreurs actifs (employés) avec leur zone de tournée. */
export type SalesDriver = {
  id: string;
  displayName: string;
  deliveryZoneId: string | null;
  deliveryZoneName: string | null;
};

export async function fetchSalesDrivers(): Promise<
  { ok: true; items: SalesDriver[] } | ApiFail
> {
  try {
    const res = await fetch("/api/v1/sales/drivers", {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseFail(res);
    const data = (await res.json()) as SalesDriver[];
    return { ok: true, items: data };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

/** D333 — feuille de préparation : commandes confirmées par livreur → client. */
export type SalesPreparationSheet = {
  date: string | null;
  drivers: Array<{
    driverId: string | null;
    driverLabel: string;
    orders: Array<{
      orderId: string;
      number: string;
      customerId: string;
      customerCode: string | null;
      customerName: string | null;
      requestedDate: string | null;
      stockShortage: boolean;
      lines: Array<{
        productId: string;
        sku: string | null;
        name: string | null;
        uom: string | null;
        qty: string;
        deliveredQty: string;
        remainingQty: string;
        availableQty: string;
        unitPrice: string;
        lineTotal: string;
      }>;
    }>;
  }>;
};

export async function fetchPreparationSheet(date?: string): Promise<
  { ok: true; data: SalesPreparationSheet } | ApiFail
> {
  try {
    const url = date?.trim()
      ? `/api/v1/sales/preparation-sheet?date=${encodeURIComponent(date.trim())}`
      : "/api/v1/sales/preparation-sheet";
    const res = await fetch(url, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as SalesPreparationSheet };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export type SalesPreparationQueue = {
  orders: Array<{
    id: string;
    number: string;
    customerCode: string | null;
    customerName: string | null;
    requestedDate: string | null;
    lineCount: number;
    totalQty: string;
    amountTotal: string;
    driverLabel: string | null;
    stockShortage: boolean;
    invoice: { id: string; number: string; status: string } | null;
  }>;
};

export async function fetchPreparationQueue(): Promise<
  { ok: true; data: SalesPreparationQueue } | ApiFail
> {
  try {
    const res = await fetch("/api/v1/sales/preparation-queue", {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as SalesPreparationQueue };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

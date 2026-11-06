/** Client helpers for cash collection (`/api/v1/cash`). */

export type CashPayerType = "CLIENT" | "DRIVER";

export type CashMethod =
  | "CASH"
  | "BANK_TRANSFER"
  | "CARD"
  | "CHEQUE"
  | "BILL_OF_EXCHANGE"
  | "OTHER";

export type CashCollection = {
  id: string;
  number: string;
  payerType: CashPayerType;
  customerId: string | null;
  customerCode: string | null;
  customerName: string | null;
  driverId: string | null;
  driverName: string | null;
  method: CashMethod;
  reference: string | null;
  bank: string | null;
  dueDate: string | null;
  notes: string | null;
  finPaymentId: string | null;
  amount: string;
  collectedAt: string;
  status: "DRAFT" | "CONFIRMED";
};

export type CashStats = {
  period: { from: string | null; to: string | null };
  totals: {
    count: number;
    amount: string;
    average: string;
    confirmedCount: number;
    confirmedAmount: string;
    draftCount: number;
    draftAmount: string;
  };
  byMethod: Array<{
    method: string;
    count: number;
    amount: string;
    share: number;
  }>;
  byPayerType: Array<{
    payerType: string;
    count: number;
    amount: string;
    share: number;
  }>;
  byDriver: Array<{
    driverId: string;
    driverName: string;
    count: number;
    amount: string;
    share: number;
    average: string;
    customerCount: number;
    methods: Array<{ method: string; amount: string }>;
  }>;
  topCustomers: Array<{
    customerId: string;
    customerCode: string | null;
    customerName: string | null;
    count: number;
    amount: string;
    share: number;
    driverCount: number;
  }>;
  daily: Array<{ date: string; count: number; amount: string }>;
};

export type CashClose = {
  id: string;
  number: string;
  cashierId: string;
  cashierName: string | null;
  expectedAmt: string;
  actualAmt: string;
  variance: string;
  closedAt: string;
  status: "CLOSED" | "PENDING_APPROVAL" | "APPROVED";
};

export type CashPage<T> = { items: T[]; nextCursor: string | null };

type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

async function api<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
      ...init,
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      return {
        ok: false,
        status: res.status,
        message: body.message ?? `HTTP ${res.status}`,
      };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

function json<T>(path: string, body: unknown, method = "POST"): Promise<ApiResult<T>> {
  return api<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function qs(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export function fetchCollections(params: {
  status?: string;
  customerId?: string;
  driverId?: string;
  payerType?: string;
  method?: string;
  from?: string;
  to?: string;
  cursor?: string;
  take?: number;
} = {}): Promise<ApiResult<CashPage<CashCollection>>> {
  return api<CashPage<CashCollection>>(`/api/v1/cash/collections${qs(params)}`);
}

export function createCollection(body: {
  payerType: CashPayerType;
  customerId: string;
  driverId?: string;
  method: CashMethod;
  reference?: string;
  bank?: string;
  dueDate?: string;
  notes?: string;
  amount: number;
  collectedAt?: string;
}): Promise<ApiResult<CashCollection>> {
  return json<CashCollection>("/api/v1/cash/collections", body);
}

export function confirmCollection(id: string): Promise<ApiResult<CashCollection>> {
  return json<CashCollection>(
    `/api/v1/cash/collections/${encodeURIComponent(id)}/confirm`,
    {},
  );
}

export function fetchCashStats(params: {
  from?: string;
  to?: string;
} = {}): Promise<ApiResult<CashStats>> {
  return api<CashStats>(`/api/v1/cash/stats${qs(params)}`);
}

export function fetchCloses(params: {
  status?: string;
  from?: string;
  to?: string;
  cursor?: string;
  take?: number;
} = {}): Promise<ApiResult<CashPage<CashClose>>> {
  return api<CashPage<CashClose>>(`/api/v1/cash/closes${qs(params)}`);
}

export function createClose(body: {
  expectedAmt: number;
  actualAmt: number;
  closedAt?: string;
}): Promise<ApiResult<CashClose>> {
  return json<CashClose>("/api/v1/cash/closes", body);
}

export function fetchVariances(params: {
  from?: string;
  to?: string;
  cursor?: string;
  take?: number;
} = {}): Promise<ApiResult<CashPage<CashClose>>> {
  return api<CashPage<CashClose>>(`/api/v1/cash/variances${qs(params)}`);
}

export function approveClose(id: string): Promise<ApiResult<CashClose>> {
  return json<CashClose>(
    `/api/v1/cash/closes/${encodeURIComponent(id)}/approve`,
    {},
  );
}

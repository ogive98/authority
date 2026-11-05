/** Client helpers for cash collection (`/api/v1/cash`). */

export type CashCollection = {
  id: string;
  number: string;
  driverId: string;
  driverName: string | null;
  amount: string;
  collectedAt: string;
  status: "DRAFT" | "CONFIRMED";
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
  from?: string;
  to?: string;
  cursor?: string;
  take?: number;
} = {}): Promise<ApiResult<CashPage<CashCollection>>> {
  return api<CashPage<CashCollection>>(`/api/v1/cash/collections${qs(params)}`);
}

export function createCollection(body: {
  driverId: string;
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

/** Client helpers for HR salary advances (`/api/v1/hr/advances`). */

export type HrAdvanceInstallment = {
  id: string;
  seq: number;
  dueYm: string;
  amount: string;
  status: string;
  bulletinId: string | null;
  deductedAt: string | null;
};

export type HrAdvance = {
  id: string;
  number: string;
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
  amount: string;
  currency: string;
  installmentsCount: number;
  firstDueYm: string;
  reason: string | null;
  notes: string | null;
  status: string;
  decidedAt: string | null;
  decisionNote: string | null;
  disbursedAt: string | null;
  disbursementMethod: string | null;
  cshDisbursementId: string | null;
  finPaymentId: string | null;
  disbursementGlEntryId: string | null;
  remaining: string;
  deducted: string;
  installments: HrAdvanceInstallment[];
  createdAt: string;
  updatedAt: string;
};

type ApiOk<T> = { ok: true; data: T };
type ApiFail = { ok: false; status: number; message: string };
export type ApiResult<T> = ApiOk<T> | ApiFail;

async function parseError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join(", ");
    if (body.message) return body.message;
  } catch {
    /* ignore */
  }
  return `Erreur ${res.status}`;
}

export const ADVANCE_STATUS_LABELS: Record<string, string> = {
  REQUESTED: "Demandée",
  APPROVED: "Approuvée",
  REJECTED: "Refusée",
  CANCELLED: "Annulée",
  DISBURSED: "Décaissée",
  CLOSED: "Soldée",
};

export const ADVANCE_METHOD_LABELS: Record<string, string> = {
  CASH: "Espèces",
  BANK_TRANSFER: "Virement",
  CARD: "Carte",
  CHEQUE: "Chèque",
  BILL_OF_EXCHANGE: "Traite",
  OTHER: "Autre",
};

export function advanceStatusTone(
  status: string,
): "success" | "warning" | "danger" | "neutral" {
  switch (status) {
    case "DISBURSED":
      return "warning";
    case "CLOSED":
      return "success";
    case "REJECTED":
    case "CANCELLED":
      return "danger";
    case "APPROVED":
      return "success";
    default:
      return "neutral";
  }
}

export function advanceStatusLabel(status: string): string {
  return ADVANCE_STATUS_LABELS[status] ?? status;
}

export function advanceMethodLabel(method: string | null): string {
  if (!method) return "—";
  return ADVANCE_METHOD_LABELS[method] ?? method;
}

export async function fetchAdvances(params?: {
  status?: string;
  employeeId?: string;
  q?: string;
  limit?: number;
}): Promise<ApiResult<{ items: HrAdvance[] }>> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.employeeId) qs.set("employeeId", params.employeeId);
  if (params?.q?.trim()) qs.set("q", params.q.trim());
  if (params?.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs}` : "";
  const res = await fetch(`/api/v1/hr/advances${suffix}`, {
    credentials: "include",
  });
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as { items: HrAdvance[] } };
}

async function post<T>(
  path: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  const res = await fetch(path, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as T };
}

export function createAdvance(input: {
  employeeId: string;
  amount: number;
  installmentsCount: number;
  firstDueYm?: string;
  reason?: string;
  notes?: string;
}): Promise<ApiResult<HrAdvance>> {
  return post("/api/v1/hr/advances", input);
}

export function approveAdvance(
  id: string,
  note?: string,
): Promise<ApiResult<HrAdvance>> {
  return post(`/api/v1/hr/advances/${id}/approve`, { note });
}

export function rejectAdvance(
  id: string,
  note?: string,
): Promise<ApiResult<HrAdvance>> {
  return post(`/api/v1/hr/advances/${id}/reject`, { note });
}

export function cancelAdvance(id: string): Promise<ApiResult<HrAdvance>> {
  return post(`/api/v1/hr/advances/${id}/cancel`);
}

export function disburseAdvance(
  id: string,
  input: {
    method: string;
    reference?: string;
    bank?: string;
    paidAt?: string;
  },
): Promise<ApiResult<HrAdvance>> {
  return post(`/api/v1/hr/advances/${id}/disburse`, input);
}

/** Next payroll periods for the schedule preview. */
export function nextPeriods(count: number, from = new Date()): string[] {
  const base = from.getUTCFullYear() * 12 + from.getUTCMonth();
  return Array.from({ length: count }, (_, index) => {
    const total = base + index;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
  });
}

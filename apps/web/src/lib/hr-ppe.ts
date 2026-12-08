/** Client helpers for HR PPE — tenues / équipements (`/api/v1/hr/ppe`). */
import { withDocSealMode } from "./doc-seal-mode";

export type HrPpeCategory =
  | "CLOTHING"
  | "FOOTWEAR"
  | "HELMET"
  | "GLOVES"
  | "OTHER";

export type HrPpeItem = {
  id: string;
  code: string;
  name: string;
  category: string;
  size: string | null;
  unit: string;
  onHand: string;
  minQty: string;
  unitCost: string | null;
  lowStock: boolean;
  active: boolean;
  createdAt: string;
};

export type HrPpeIssue = {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  itemSize: string | null;
  unit: string;
  quantity: string;
  issuedAt: string;
  condition: string;
  status: string;
  returnedAt: string | null;
  returnCondition: string | null;
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
  dischargeDocumentId: string | null;
  unitCost: string | null;
  amount: string | null;
  glEntryId: string | null;
  glEntryNumber: string | null;
  glSkipReason: string | null;
  notes: string | null;
  createdAt: string;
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

export const PPE_CATEGORY_LABELS: Record<HrPpeCategory, string> = {
  CLOTHING: "Tenue / blouse",
  FOOTWEAR: "Chaussures / bottes",
  HELMET: "Casque",
  GLOVES: "Gants",
  OTHER: "Autre",
};

export const PPE_CONDITION_LABELS: Record<string, string> = {
  NEW: "Neuf",
  GOOD: "Bon état",
  WORN: "Usagé",
};

export const PPE_STATUS_LABELS: Record<string, string> = {
  ISSUED: "Remis",
  RETURNED: "Restitué",
  LOST: "Perdu",
};

export function ppeStatusTone(
  status: string,
): "success" | "neutral" | "danger" {
  switch (status) {
    case "ISSUED":
      return "success";
    case "LOST":
      return "danger";
    default:
      return "neutral";
  }
}

export function ppeCategoryLabel(category: string): string {
  return PPE_CATEGORY_LABELS[category as HrPpeCategory] ?? category;
}

export async function fetchPpeItems(params?: {
  q?: string;
  activeOnly?: boolean;
  lowStock?: boolean;
}): Promise<ApiResult<{ items: HrPpeItem[] }>> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set("q", params.q.trim());
  if (params?.activeOnly) qs.set("activeOnly", "1");
  if (params?.lowStock) qs.set("lowStock", "1");
  const suffix = qs.toString() ? `?${qs}` : "";
  const res = await fetch(`/api/v1/hr/ppe/items${suffix}`, {
    credentials: "include",
  });
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as { items: HrPpeItem[] } };
}

export async function createPpeItem(input: {
  code: string;
  name: string;
  category: HrPpeCategory;
  size?: string;
  unit?: string;
  onHand?: number;
  minQty?: number;
  unitCost?: number;
}): Promise<ApiResult<HrPpeItem>> {
  const res = await fetch("/api/v1/hr/ppe/items", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as HrPpeItem };
}

export async function patchPpeItem(
  id: string,
  input: {
    name?: string;
    category?: HrPpeCategory;
    size?: string;
    unit?: string;
    minQty?: number;
    unitCost?: number;
    active?: boolean;
  },
): Promise<ApiResult<HrPpeItem>> {
  const res = await fetch(`/api/v1/hr/ppe/items/${encodeURIComponent(id)}`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as HrPpeItem };
}

export async function receivePpeStock(
  itemId: string,
  input: {
    quantity: number;
    receivedAt: string;
    reference?: string;
    notes?: string;
  },
): Promise<ApiResult<HrPpeItem>> {
  const res = await fetch(
    `/api/v1/hr/ppe/items/${encodeURIComponent(itemId)}/receipts`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as HrPpeItem };
}

export async function fetchPpeIssues(params?: {
  employeeId?: string;
  itemId?: string;
  status?: string;
  q?: string;
  limit?: number;
}): Promise<ApiResult<{ items: HrPpeIssue[] }>> {
  const qs = new URLSearchParams();
  if (params?.employeeId) qs.set("employeeId", params.employeeId);
  if (params?.itemId) qs.set("itemId", params.itemId);
  if (params?.status) qs.set("status", params.status);
  if (params?.q?.trim()) qs.set("q", params.q.trim());
  if (params?.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs}` : "";
  const res = await fetch(`/api/v1/hr/ppe/issues${suffix}`, {
    credentials: "include",
  });
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as { items: HrPpeIssue[] } };
}

export async function createPpeIssue(input: {
  employeeId: string;
  itemId: string;
  quantity: number;
  issuedAt: string;
  condition?: string;
  notes?: string;
}): Promise<ApiResult<HrPpeIssue>> {
  const res = await fetch("/api/v1/hr/ppe/issues", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as HrPpeIssue };
}

export async function returnPpeIssue(
  id: string,
  input: { returnedAt: string; condition?: string; notes?: string },
): Promise<ApiResult<HrPpeIssue>> {
  const res = await fetch(
    `/api/v1/hr/ppe/issues/${encodeURIComponent(id)}/return`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as HrPpeIssue };
}

export async function losePpeIssue(
  id: string,
  input: { notes?: string },
): Promise<ApiResult<HrPpeIssue>> {
  const res = await fetch(
    `/api/v1/hr/ppe/issues/${encodeURIComponent(id)}/lost`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!res.ok) {
    return { ok: false, status: res.status, message: await parseError(res) };
  }
  return { ok: true, data: (await res.json()) as HrPpeIssue };
}

export async function downloadPpeDischarge(
  id: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(
      withDocSealMode(
        `/api/v1/hr/ppe/issues/${encodeURIComponent(id)}/discharge/pdf`,
      ),
      { credentials: "include" },
    );
    if (!res.ok) {
      return { ok: false, message: await parseError(res) };
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      res.headers.get("Content-Disposition")?.match(/filename="?([^"]+)"?/)?.[1] ??
      `decharge-epi-${id}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch {
    return { ok: false, message: "Réseau indisponible." };
  }
}

/** Client helpers for cash collection (`/api/v1/cash`). */
import { withDocSealMode } from "./doc-seal-mode";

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

export type CashDisbursementCategory =
  | "SUPPLIER"
  | "SALARY"
  | "EXPENSE"
  | "ADVANCE";

export type CashDisbursementPayeeType =
  | "SUPPLIER"
  | "EMPLOYEE"
  | "CUSTOMER"
  | "OTHER";

export type CashDisbursement = {
  id: string;
  number: string;
  category: CashDisbursementCategory;
  payeeType: CashDisbursementPayeeType;
  supplierId: string | null;
  supplierName: string | null;
  employeeId: string | null;
  employeeName: string | null;
  customerId: string | null;
  customerName: string | null;
  payeeName: string;
  apBillId: string | null;
  apBillNumber: string | null;
  bulletinId: string | null;
  bulletinNumber: string | null;
  method: CashMethod;
  reference: string | null;
  bank: string | null;
  dueDate: string | null;
  notes: string | null;
  amount: string;
  paidAt: string;
  status: "DRAFT" | "CONFIRMED";
  finPaymentId: string | null;
  finPaymentNumber: string | null;
  createdAt: string;
};

export type CashDisbursementStats = {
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
  byCategory: Array<{
    category: string;
    count: number;
    amount: string;
    share: number;
  }>;
  byMethod: Array<{
    method: string;
    count: number;
    amount: string;
    share: number;
  }>;
  byPayeeType: Array<{
    payeeType: string;
    count: number;
    amount: string;
    share: number;
  }>;
  apBills: {
    linkedCount: number;
    linkedAmount: string;
    unlinkedCount: number;
    unlinkedAmount: string;
  };
  topSuppliers: Array<{
    supplierId: string;
    supplierName: string;
    count: number;
    amount: string;
    share: number;
    lastPaidAt: string | null;
  }>;
  topEmployees: Array<{
    employeeId: string;
    employeeName: string;
    count: number;
    amount: string;
    share: number;
    lastPaidAt: string | null;
  }>;
  topFamilies: Array<{
    typeKey: string;
    typeLabel: string | null;
    amount: string;
    share: number;
    lineCount: number;
    productCount: number;
  }>;
  daily: Array<{ date: string; count: number; amount: string }>;
};

export type CashPosition = {
  asOf: string;
  basis: {
    closeId: string;
    number: string;
    closedAt: string;
    actualAmt: string;
  } | null;
  since: {
    cashIn: string;
    cashOut: string;
    net: string;
    collectionCount: number;
    disbursementCount: number;
  };
  position: string;
  today: { cashIn: string; cashOut: string; net: string };
};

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

export type CashDisbursementSort =
  | "date_desc"
  | "date_asc"
  | "amount_desc"
  | "amount_asc";

export function fetchDisbursements(params: {
  status?: string;
  category?: string;
  method?: string;
  supplierId?: string;
  employeeId?: string;
  customerId?: string;
  q?: string;
  from?: string;
  to?: string;
  sort?: CashDisbursementSort;
  cursor?: string;
  take?: number;
} = {}): Promise<ApiResult<CashPage<CashDisbursement>>> {
  return api<CashPage<CashDisbursement>>(`/api/v1/cash/disbursements${qs(params)}`);
}

export function createDisbursement(body: {
  category: CashDisbursementCategory;
  payeeType?: CashDisbursementPayeeType;
  supplierId?: string;
  employeeId?: string;
  customerId?: string;
  payeeName?: string;
  apBillId?: string;
  bulletinId?: string;
  method: CashMethod;
  reference?: string;
  bank?: string;
  dueDate?: string;
  notes?: string;
  amount: number;
  paidAt?: string;
}): Promise<ApiResult<CashDisbursement>> {
  return json<CashDisbursement>("/api/v1/cash/disbursements", body);
}

export function confirmDisbursement(
  id: string,
): Promise<ApiResult<CashDisbursement>> {
  return json<CashDisbursement>(
    `/api/v1/cash/disbursements/${encodeURIComponent(id)}/confirm`,
    {},
  );
}

export function fetchDisbursementStats(params: {
  from?: string;
  to?: string;
} = {}): Promise<ApiResult<CashDisbursementStats>> {
  return api<CashDisbursementStats>(
    `/api/v1/cash/disbursement-stats${qs(params)}`,
  );
}

export function fetchCashPosition(): Promise<ApiResult<CashPosition>> {
  return api<CashPosition>("/api/v1/cash/position");
}

/** Reçu de caisse (encaissement) ou ordre de virement / paiement (décaissement). */
export type CashDocumentKind = "collection" | "disbursement";

export type CashDocumentLabels = {
  /** Titre du document émis. */
  title: string;
  /** Verbe utilisé par les boutons (« Télécharger l’… »). */
  action: string;
  /** Article défini élidé ou non (« l’ », « le », « la »). */
  article: "l’" | "le " | "la ";
  /** Message après envoi. */
  sent: string;
};

/** Document contextuel d'un encaissement — dépend du mode de règlement. */
export function collectionDocumentLabels(method: CashMethod): CashDocumentLabels {
  switch (method) {
    case "CHEQUE":
      return { title: "Reçu de chèque", action: "reçu de chèque", article: "le ", sent: "Reçu de chèque envoyé à" };
    case "BILL_OF_EXCHANGE":
      return { title: "Reçu de traite", action: "reçu de traite", article: "le ", sent: "Reçu de traite envoyé à" };
    case "BANK_TRANSFER":
      return { title: "Reçu de virement", action: "reçu de virement", article: "le ", sent: "Reçu de virement envoyé à" };
    case "CARD":
      return { title: "Reçu de paiement carte", action: "reçu de paiement carte", article: "le ", sent: "Reçu de paiement carte envoyé à" };
    default:
      return { title: "Reçu de caisse", action: "reçu de caisse", article: "le ", sent: "Reçu de caisse envoyé à" };
  }
}

/** Document contextuel d'un décaissement — dépend du mode de règlement. */
export function disbursementDocumentLabels(method: CashMethod): CashDocumentLabels {
  switch (method) {
    case "BANK_TRANSFER":
      return { title: "Ordre de virement", action: "ordre de virement", article: "l’", sent: "Ordre de virement envoyé à" };
    case "CHEQUE":
      return { title: "Reçu de paiement par chèque", action: "reçu de paiement par chèque", article: "le ", sent: "Reçu de chèque envoyé à" };
    case "BILL_OF_EXCHANGE":
      return { title: "Reçu de paiement par traite", action: "reçu de paiement par traite", article: "le ", sent: "Reçu de traite envoyé à" };
    case "CASH":
      return { title: "Reçu de sortie de caisse", action: "reçu de sortie de caisse", article: "le ", sent: "Reçu de sortie de caisse envoyé à" };
    case "CARD":
      return { title: "Ticket de paiement carte", action: "ticket de paiement carte", article: "le ", sent: "Ticket de paiement carte envoyé à" };
    default:
      return { title: "Attestation de paiement", action: "attestation de paiement", article: "l’", sent: "Attestation de paiement envoyée à" };
  }
}

const CASH_DOCUMENT_PATHS = {
  collection: {
    pdf: (id: string) =>
      withDocSealMode(
        `/api/v1/cash/collections/${encodeURIComponent(id)}/receipt`,
      ),
    send: (id: string) =>
      `/api/v1/cash/collections/${encodeURIComponent(id)}/send-receipt`,
    fallback: "recu-de-caisse.pdf",
  },
  disbursement: {
    pdf: (id: string) =>
      withDocSealMode(
        `/api/v1/cash/disbursements/${encodeURIComponent(id)}/transfer-order`,
      ),
    send: (id: string) =>
      `/api/v1/cash/disbursements/${encodeURIComponent(id)}/send-transfer-order`,
    fallback: "ordre-de-virement.pdf",
  },
} as const;

async function fetchCashDocumentBlob(
  kind: CashDocumentKind,
  id: string,
): Promise<
  | { ok: true; blob: Blob; filename: string }
  | { ok: false; status: number; message: string }
> {
  const preset = CASH_DOCUMENT_PATHS[kind];
  try {
    const res = await fetch(preset.pdf(id), { credentials: "include" });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      return {
        ok: false,
        status: res.status,
        message: body.message ?? `HTTP ${res.status}`,
      };
    }
    const cd = res.headers.get("Content-Disposition") ?? "";
    const match = /filename="([^"]+)"/.exec(cd);
    return {
      ok: true,
      blob: await res.blob(),
      filename: match?.[1] ?? preset.fallback,
    };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function downloadCashDocument(
  kind: CashDocumentKind,
  id: string,
): Promise<ApiResult<{ filename: string }>> {
  const res = await fetchCashDocumentBlob(kind, id);
  if (!res.ok) return res;
  const url = URL.createObjectURL(res.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = res.filename;
  a.click();
  URL.revokeObjectURL(url);
  return { ok: true, data: { filename: res.filename } };
}

/** Ouvre le PDF dans un onglet : aperçu puis impression par le lecteur. */
export async function printCashDocument(
  kind: CashDocumentKind,
  id: string,
): Promise<ApiResult<null>> {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  const res = await fetchCashDocumentBlob(kind, id);
  if (!res.ok) {
    tab?.close();
    return res;
  }
  const url = URL.createObjectURL(res.blob);
  if (tab) {
    tab.location.href = url;
  } else {
    window.open(url, "_blank");
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { ok: true, data: null };
}

/** Aperçu du reçu / de l'ordre de virement dans un nouvel onglet. */
export async function openCashDocument(
  kind: CashDocumentKind,
  id: string,
): Promise<ApiResult<null>> {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  const res = await fetchCashDocumentBlob(kind, id);
  if (!res.ok) {
    tab?.close();
    return res;
  }
  const url = URL.createObjectURL(res.blob);
  if (tab) {
    tab.location.href = url;
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { ok: true, data: null };
}

export type CashDocumentSent = {
  sentTo: string;
  documentId: string;
  filename: string;
};

export function sendCashDocument(
  kind: CashDocumentKind,
  id: string,
): Promise<ApiResult<CashDocumentSent>> {
  return json<CashDocumentSent>(CASH_DOCUMENT_PATHS[kind].send(id), {});
}

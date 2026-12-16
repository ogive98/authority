/** Client helpers for the Print Engine (`/api/v1/print`). */

import { withDocSealMode } from "@/lib/doc-seal-mode";

export type PrintJobStatus = "QUEUED" | "CLAIMED" | "PRINTED" | "FAILED";

export type PrintJob = {
  id: string;
  companyId: string;
  templateId: string;
  lotId: string | null;
  status: PrintJobStatus;
  copies: number;
  printerName: string | null;
  agentId: string | null;
  idempotencyKey: string;
  reprintOfId: string | null;
  html: string;
  payloadJson: Record<string, unknown> | null;
  widthMm: number;
  heightMm: number;
  error: string | null;
  /** Claim attempts so far (1..PRINT_MAX_ATTEMPTS) — drives the retry budget. */
  attempts: number;
  /** When the server will re-queue a failed job (null = immediate/idle). */
  nextAttemptAt: string | null;
  claimedAt: string | null;
  printedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PrintPreset = {
  code: string;
  name: string;
  widthMm: number;
  heightMm: number;
  productHint: string;
  installedTemplateId: string | null;
  productId: string | null;
  active: boolean;
};

export type LayoutElementKind =
  | "productionDate"
  | "dlc"
  | "netWeight"
  | "lotCode"
  | "text"
  | "barcode"
  | "image"
  | "shape";

export type LayoutBarcodeFormat = "CODE128" | "EAN13" | "QR";

export type LayoutImageFit = "contain" | "fill";

export type LayoutShapeType = "rect" | "ellipse" | "line";

export type LayoutRotationOrigin = "tl" | "center";

/** Open-source fonts embedded in the editor and in the server-side PDF. */
export type LayoutFontId =
  | "sans"
  | "serif"
  | "roboto"
  | "montserrat"
  | "oswald"
  | "barlowCondensed"
  | "merriweather"
  | "naskh"
  | "mono";

export const LAYOUT_FONTS: Array<{
  id: LayoutFontId;
  label: string;
  stack: string;
  group: "Système" | "Open source";
}> = [
  { id: "sans", label: "Système sans", stack: "Tahoma, Arial, sans-serif", group: "Système" },
  { id: "serif", label: "Système serif", stack: "Georgia, 'Times New Roman', serif", group: "Système" },
  {
    id: "roboto",
    label: "Roboto",
    stack: "\"Authority Roboto\", Tahoma, Arial, sans-serif",
    group: "Open source",
  },
  {
    id: "montserrat",
    label: "Montserrat",
    stack: "\"Authority Montserrat\", Tahoma, Arial, sans-serif",
    group: "Open source",
  },
  {
    id: "oswald",
    label: "Oswald",
    stack: "\"Authority Oswald\", Tahoma, Arial, sans-serif",
    group: "Open source",
  },
  {
    id: "barlowCondensed",
    label: "Barlow Condensed",
    stack: "\"Authority Barlow Condensed\", Tahoma, Arial, sans-serif",
    group: "Open source",
  },
  {
    id: "merriweather",
    label: "Merriweather",
    stack: "\"Authority Merriweather\", Georgia, 'Times New Roman', serif",
    group: "Open source",
  },
  {
    id: "naskh",
    label: "Noto Naskh Arabic",
    stack: "\"Authority Noto Naskh Arabic\", Tahoma, Arial, sans-serif",
    group: "Open source",
  },
  {
    id: "mono",
    label: "Roboto Mono",
    stack: "\"Authority Roboto Mono\", ui-monospace, Menlo, monospace",
    group: "Open source",
  },
];

export function layoutFontStack(id: LayoutFontId): string {
  return LAYOUT_FONTS.find((font) => font.id === id)?.stack ?? LAYOUT_FONTS[0].stack;
}

export type LayoutElement = {
  id: string;
  kind: LayoutElementKind;
  text: string;
  suffix: string | null;
  suffixRtl: boolean;
  suffixGapMm: number;
  xMm: number;
  yMm: number;
  widthMm: number | null;
  /** Shape box height; other kinds size themselves. */
  heightMm?: number;
  fontSizeMm: number;
  bold: boolean;
  italic: boolean;
  align: "left" | "center" | "right";
  rotationDeg: number;
  /** Legacy elements pivot on their top-left corner; new ones on their centre. */
  rotationOrigin?: LayoutRotationOrigin;
  lineHeight: number;
  font: LayoutFontId;
  underline?: boolean;
  invert?: boolean;
  letterSpacingMm?: number;
  locked?: boolean;
  barcodeFormat?: LayoutBarcodeFormat;
  barcodeHeightMm?: number;
  barcodeShowText?: boolean;
  assetId?: string | null;
  imageHeightMm?: number;
  imageFit?: LayoutImageFit;
  shapeType?: LayoutShapeType;
  strokeMm?: number;
  filled?: boolean;
};

export type LabelLayout = { version: 1; elements: LayoutElement[] };

export type PrintTemplate = {
  id: string;
  code: string;
  name: string;
  html: string | null;
  layoutJson: LabelLayout | null;
  hasBackground?: boolean;
  productId: string | null;
  /** Client variant: this template only prints for that customer. */
  customerId?: string | null;
  customerName?: string | null;
  widthMm: number;
  heightMm: number;
  /** Calibration TSC appliquée à chaque job créé depuis ce modèle. */
  rotationDeg: number;
  offsetXmm: number;
  offsetYmm: number;
  scalePercent: number;
  active: boolean;
  updatedAt: string;
};

export type PendingCount = { labels: number; jobs: number; orders: number };

export type OrderDemandLine = {
  id: string;
  lineNo: number;
  productId: string;
  sku: string | null;
  name: string | null;
  family: string | null;
  uom: string | null;
  qty: string;
  netWeightG: number | null;
  labelRule: string;
  copies: number;
  queued: number;
  printed: boolean;
  templateId: string | null;
  templateCode: string | null;
  suggestedProductionDate: string;
  suggestedDlc: string | null;
  suggestedLotCode: string | null;
  /** Dates and lot come from today's salubrité certificate, not product rules. */
  datesFromCertificate: boolean;
};

export type OrderDemandOrder = {
  id: string;
  number: string;
  customerId: string;
  customerCode: string | null;
  customerName: string | null;
  confirmedAt: string | null;
  lines: OrderDemandLine[];
  pendingLabels: number;
};

export type OrderDemand = {
  totals: {
    pendingLabels: number;
    pendingLines: number;
    unmappedLines: number;
    orders: number;
  };
  orders: OrderDemandOrder[];
  customers: Array<{ id: string; code: string; name: string }>;
  families: string[];
  lots: string[];
  templates: Array<{
    id: string;
    code: string;
    name: string;
    productId: string | null;
    customerId?: string | null;
    customerName?: string | null;
    widthMm: number;
    heightMm: number;
  }>;
};

export type PrintAgentRoute = { templateId: string; printerName: string };

export type PrintAgent = {
  id: string;
  hostname: string;
  /** Operator label; falls back to the hostname in the UI. */
  name: string | null;
  status: string;
  /** Agent heartbeat sends objects; seeded/legacy rows may hold plain names. */
  printersJson:
    | Array<{ name: string; driver?: string; isDefault?: boolean } | string>
    | null;
  defaultPrinter: string | null;
  routes: PrintAgentRoute[];
  appVersion: string | null;
  lastSeenAt: string;
  online: boolean;
  counters: {
    queued: number;
    claimed: number;
    printed: number;
    failed: number;
    printed24h: number;
    failed24h: number;
    lastPrintedAt: string | null;
  };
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
      return { ok: false, status: res.status, message: body.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function fetchPrintPresets(): Promise<ApiResult<PrintPreset[]>> {
  return api<PrintPreset[]>("/api/v1/print/presets");
}

export async function installPrintPreset(
  code: string,
  force = false,
): Promise<ApiResult<PrintTemplate>> {
  return api<PrintTemplate>(`/api/v1/print/presets/${encodeURIComponent(code)}/install`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ force }),
  });
}

export async function fetchPrintTemplates(): Promise<ApiResult<PrintTemplate[]>> {
  return api<PrintTemplate[]>("/api/v1/print/templates");
}

export async function updatePrintTemplate(
  id: string,
  body: {
    productId?: string | null;
    active?: boolean;
    rotationDeg?: number;
    offsetXmm?: number;
    offsetYmm?: number;
    scalePercent?: number;
    layoutJson?: LabelLayout;
  },
): Promise<ApiResult<PrintTemplate>> {
  return api<PrintTemplate>(`/api/v1/print/templates/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function createPrintTemplate(body: {
  code: string;
  name: string;
  widthMm: number;
  heightMm: number;
}): Promise<ApiResult<PrintTemplate>> {
  return api<PrintTemplate>("/api/v1/print/templates", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Clones a template into a variant bound to one customer. */
export async function createTemplateVariant(
  templateId: string,
  customerId: string,
): Promise<ApiResult<PrintTemplate & { customerName: string | null }>> {
  return api(`/api/v1/print/templates/${templateId}/variant`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customerId }),
  });
}

/** Binds (or clones) a template to a product — line-level model choice. */
export async function bindProductTemplate(
  productId: string,
  templateId: string,
): Promise<
  ApiResult<{ templateId: string; cloned: boolean; code?: string }>
> {
  return api(`/api/v1/print/products/${productId}/label-template`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ templateId }),
  });
}

export async function uploadTemplateBackground(
  id: string,
  file: File,
): Promise<ApiResult<{ ok: true; mime: string; size: number }>> {
  const form = new FormData();
  form.append("file", file);
  return api(`/api/v1/print/templates/${id}/background`, {
    method: "POST",
    body: form,
  });
}

export async function deleteTemplateBackground(
  id: string,
): Promise<ApiResult<{ ok: true }>> {
  return api(`/api/v1/print/templates/${id}/background`, {
    method: "DELETE",
  });
}

export function templateBackgroundUrl(id: string, version?: string): string {
  const suffix = version ? `?v=${encodeURIComponent(version)}` : "";
  return `/api/v1/print/templates/${id}/background${suffix}`;
}

export type TemplateAsset = { id: string; mime: string; sizeBytes: number };

/** Embedded artwork referenced by image elements of the layout. */
export async function uploadTemplateAsset(
  templateId: string,
  file: File,
): Promise<ApiResult<TemplateAsset>> {
  const form = new FormData();
  form.append("file", file);
  return api(`/api/v1/print/templates/${templateId}/assets`, {
    method: "POST",
    body: form,
  });
}

export async function deleteTemplateAsset(
  templateId: string,
  assetId: string,
): Promise<ApiResult<{ ok: true }>> {
  return api(`/api/v1/print/templates/${templateId}/assets/${assetId}`, {
    method: "DELETE",
  });
}

export function templateAssetUrl(
  templateId: string,
  assetId: string,
): string {
  return `/api/v1/print/templates/${templateId}/assets/${assetId}`;
}

export async function fetchPendingCount(): Promise<ApiResult<PendingCount>> {
  return api<PendingCount>("/api/v1/print/print-jobs/pending-count");
}

/** Fired when an order is confirmed or labels are queued — refreshes the bell at once. */
export const PRINT_DEMAND_EVENT = "authority:print-demand-changed";

export function notifyPrintDemandChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PRINT_DEMAND_EVENT));
  }
}

export async function fetchOrderDemand(): Promise<ApiResult<OrderDemand>> {
  return api<OrderDemand>("/api/v1/print/order-demand");
}

export async function createOrderJobs(body: {
  orderIds?: string[];
  typeKeys?: string[];
  templateId?: string;
  printerName?: string;
  agentId?: string;
  packDate?: string;
  lines?: Array<{
    orderLineId: string;
    copies?: number;
    templateId?: string;
    productionDate?: string;
    dlc?: string;
  }>;
}): Promise<
  ApiResult<{ created: number; labels: number; jobIds: string[]; skipped: unknown[] }>
> {
  return api("/api/v1/print/order-jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function createPrintJob(body: {
  templateId: string;
  productId?: string;
  lotId?: string;
  copies?: number;
  printerName?: string;
  agentId?: string;
  lotCode?: string;
  productionDate?: string;
  packDate?: string;
  dlc?: string;
}): Promise<ApiResult<{ job: PrintJob; replayed: boolean }>> {
  return api("/api/v1/print/print-jobs", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify(body),
  });
}

export async function fetchPrintJobs(params?: {
  status?: PrintJobStatus;
  limit?: number;
}): Promise<ApiResult<PrintJob[]>> {
  const sp = new URLSearchParams();
  if (params?.status) sp.set("status", params.status);
  if (params?.limit) sp.set("limit", String(params.limit));
  const qs = sp.toString();
  return api<PrintJob[]>(`/api/v1/print/print-jobs${qs ? `?${qs}` : ""}`);
}

export async function reprintJob(
  id: string,
  body: { copies?: number; printerName?: string } = {},
): Promise<ApiResult<{ job: PrintJob; replayed: boolean }>> {
  return api(`/api/v1/print/print-jobs/${id}/reprint`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify(body),
  });
}

export async function cancelPrintJob(
  id: string,
): Promise<ApiResult<{ ok: true }>> {
  return api<{ ok: true }>(`/api/v1/print/print-jobs/${id}`, {
    method: "DELETE",
  });
}

export function printJobPdfUrl(id: string): string {
  return withDocSealMode(`/api/v1/print/print-jobs/${id}/pdf`);
}

export async function fetchPrintAgents(): Promise<ApiResult<PrintAgent[]>> {
  return api<PrintAgent[]>("/api/v1/print/agents");
}

/** Station label, default printer and per-template routing. */
export async function updatePrintAgent(
  id: string,
  body: {
    name?: string | null;
    defaultPrinter?: string | null;
    routes?: PrintAgentRoute[];
  },
): Promise<ApiResult<PrintAgent>> {
  return api<PrintAgent>(`/api/v1/print/print-agents/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Re-queues a FAILED job with a fresh attempt budget. */
export async function retryPrintJob(
  id: string,
): Promise<ApiResult<{ job: PrintJob }>> {
  return api<{ job: PrintJob }>(`/api/v1/print/print-jobs/${id}/retry`, {
    method: "POST",
  });
}

/** Downloads the ZIP folder of label PDFs for the current selection. */
export async function downloadLabelsZip(params?: {
  status?: PrintJobStatus;
  orderIds?: string[];
  typeKeys?: string[];
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const sp = new URLSearchParams();
  if (params?.status) sp.set("status", params.status);
  if (params?.orderIds?.length) sp.set("orderIds", params.orderIds.join(","));
  if (params?.typeKeys?.length) sp.set("typeKeys", params.typeKeys.join(","));
  try {
    const qs = sp.toString();
    const res = await fetch(
      `/api/v1/print/print-jobs/export.zip${qs ? `?${qs}` : ""}`,
      { credentials: "include", cache: "no-store" },
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      return { ok: false, message: body.message ?? `HTTP ${res.status}` };
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `etiquettes-${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch {
    return { ok: false, message: "Réseau indisponible." };
  }
}

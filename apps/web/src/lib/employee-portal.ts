/** Employee Portal client helpers (`/api/v1/employee-portal`). */

import type { AttAbsence, AttAbsenceStatus, AttAbsenceType } from "@/lib/attendance";
import type { CrateDriverDetail, CrateSheet } from "@/lib/delivery-crates";
import type { PortalFeatureMap } from "@/lib/portal-features";
import type { SalesPreparationSheet } from "@/lib/sales";
import { withDocSealMode } from "@/lib/doc-seal-mode";

export const EMPLOYEE_PORTAL_LOGIN_PATH = "/employee-portal/login";
export const EMPLOYEE_PORTAL_HOME_PATH = "/employee-portal";
export const EMPLOYEE_PORTAL_CONGES_PATH = "/employee-portal/conges";
export const EMPLOYEE_PORTAL_EQUIPEMENTS_PATH = "/employee-portal/equipements";
export const EMPLOYEE_PORTAL_AVANCES_PATH = "/employee-portal/avances";
export const EMPLOYEE_PORTAL_BULLETINS_PATH = "/employee-portal/bulletins";
export const EMPLOYEE_PORTAL_DOCUMENTS_PATH = "/employee-portal/documents";
export const EMPLOYEE_PORTAL_PROFIL_PATH = "/employee-portal/profil";
export const EMPLOYEE_PORTAL_PREPARATION_PATH = "/employee-portal/preparation";
export const EMPLOYEE_PORTAL_MESSAGES_PATH = "/employee-portal/messages";
export const EMPLOYEE_PORTAL_CAISSES_PATH = "/employee-portal/caisses";
export const EMPLOYEE_PORTAL_COOKIE_NAME =
  "authority_employee_portal_session";

/**
 * Base absolue de l'API pour les builds statiques (portal-pwa) : priorité à
 * NEXT_PUBLIC_API_ORIGIN (build), puis au fichier public/api-origin.js de
 * portal-pwa (window.AUTHORITY_API_ORIGIN, modifiable sans rebuild). Chaîne
 * vide → URLs relatives servies par le proxy Next (/api/* → API).
 */
function resolveApiOrigin(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_ORIGIN;
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  if (typeof window !== "undefined") {
    const fromWindow = (
      window as { AUTHORITY_API_ORIGIN?: unknown }
    ).AUTHORITY_API_ORIGIN;
    if (typeof fromWindow === "string") return fromWindow.replace(/\/+$/, "");
  }
  return "";
}

const API_ORIGIN: string = resolveApiOrigin();

export const EMPLOYEE_PORTAL_API = {
  login: `${API_ORIGIN}/api/v1/employee-portal/auth/login`,
  logout: `${API_ORIGIN}/api/v1/employee-portal/auth/logout`,
  me: `${API_ORIGIN}/api/v1/employee-portal/me`,
  bank: `${API_ORIGIN}/api/v1/employee-portal/me/bank`,
  dashboard: `${API_ORIGIN}/api/v1/employee-portal/dashboard`,
  absences: `${API_ORIGIN}/api/v1/employee-portal/absences`,
  calendar: `${API_ORIGIN}/api/v1/employee-portal/calendar`,
  bulletins: `${API_ORIGIN}/api/v1/employee-portal/bulletins`,
  documents: `${API_ORIGIN}/api/v1/employee-portal/documents`,
  ppe: `${API_ORIGIN}/api/v1/employee-portal/ppe`,
  advances: `${API_ORIGIN}/api/v1/employee-portal/advances`,
  deliveryQueue: `${API_ORIGIN}/api/v1/employee-portal/delivery-queue`,
  preparationQueue: `${API_ORIGIN}/api/v1/employee-portal/preparation-queue`,
  preparationSheet: `${API_ORIGIN}/api/v1/employee-portal/preparation-sheet`,
  preparationConfirm: `${API_ORIGIN}/api/v1/employee-portal/preparation-sheet/confirm`,
  crates: `${API_ORIGIN}/api/v1/employee-portal/crates`,
  messaging: `${API_ORIGIN}/api/v1/employee-portal/messaging`,
  messagingMessages: `${API_ORIGIN}/api/v1/employee-portal/messaging/messages`,
  messagingAttachments: `${API_ORIGIN}/api/v1/employee-portal/messaging/attachments`,
  messagingRead: `${API_ORIGIN}/api/v1/employee-portal/messaging/read`,
} as const;

export type PortalEmployeeProfile = {
  employeeId: string;
  companyId: string;
  matricule: string;
  displayName: string;
  status: string;
  department: string | null;
  jobTitle: string | null;
  siteName: string | null;
  email: string | null;
  cinNo: string | null;
  address: string | null;
  bankName: string | null;
  bankAgency: string | null;
  bankAccount: string | null;
  bankAccountFormatted: string | null;
  bankAccountValid: boolean;
  bankAccountMasked: string | null;
  hiredAt: string | null;
  photoDocumentId: string | null;
  hasAttestationPdf: boolean;
};

export type EmployeePortalMe = {
  user: {
    id: string;
    email: string;
    displayName: string;
    status: string;
    locale: string;
    timezone: string;
    mfaEnabled: boolean;
  };
  employee: {
    employeeId: string;
    companyId: string;
    matricule: string;
    displayName: string;
    status: string;
  };
  profile: PortalEmployeeProfile;
  features?: PortalFeatureMap;
  realm: "employee_portal";
};

export type PortalDashboard = {
  pendingAbsences: number;
  approvedAbsences: number;
  documentCount: number;
  lastBulletin: {
    id: string;
    number: string;
    periodYm: string;
    netPay: string;
    currency: string;
  } | null;
};

export type PortalDocument = {
  id: string;
  number: string;
  title: string;
  mime: string;
  size: string;
  kindCode: string | null;
  kindName: string | null;
  createdAt: string;
};

/** Own bulletin (portal-safe — no company/snapshot internals). */
export type PortalBulletin = {
  id: string;
  number: string;
  periodYm: string;
  employeeId: string;
  contractId: string;
  wageBase: string;
  cnssEmployeeAmount: string;
  cnssEmployerAmount: string;
  irppMonthly: string;
  netPay: string;
  currency: string;
  pdfDocumentId: string | null;
  employeeName: string | null;
  matricule: string | null;
  contractNumber: string | null;
  annualTaxableBeforeAbat: string | null;
  abatChefAnnual: string | null;
  abatEnfantAnnual: string | null;
  abatTotalAnnual: string | null;
  taxChefDeFamille: boolean | null;
  taxEnfantCount: number | null;
  createdAt: string;
};

export function portalAbsenceTypeLabel(type: AttAbsenceType): string {
  switch (type) {
    case "PAID":
      return "Congé payé";
    case "UNPAID":
      return "Absence non payée";
    case "OTHER":
      return "Autre";
    default:
      return type;
  }
}

export function portalAbsenceStatusLabel(status: AttAbsenceStatus): string {
  switch (status) {
    case "REQUESTED":
      return "Demandé";
    case "APPROVED":
      return "Approuvé";
    case "REJECTED":
      return "Refusé";
    case "CANCELLED":
      return "Annulé";
    default:
      return status;
  }
}

/**
 * True when Employee Portal session is missing/invalid (redirect to login).
 * Do NOT treat 503/timeout as logout — Nest watch restarts are transient.
 */
export function shouldHideEmployeePortal(httpStatus: number): boolean {
  return httpStatus === 401 || httpStatus === 403;
}

/** API unreachable — keep cookie, show retry (not login). */
export function isEmployeePortalApiUnavailable(httpStatus: number): boolean {
  return httpStatus === 503 || httpStatus === 502 || httpStatus === 504;
}

function apiOrigin(): string {
  return process.env.AUTHORITY_API_ORIGIN ?? "http://127.0.0.1:3001";
}

async function cookieHeader(): Promise<string> {
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  return jar
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
}

/**
 * Fetch isomorphe : côté serveur (SSR apps/web) il cible AUTHORITY_API_ORIGIN
 * en transmettant le cookie de la requête ; côté navigateur il utilise les
 * URLs de EMPLOYEE_PORTAL_API (relatives via proxy, ou absolues en build
 * statique) avec credentials: "include".
 */
async function portalFetch<T>(
  path: string,
): Promise<{ status: number; data: T | null }> {
  const isServer = typeof window === "undefined";
  try {
    const res = await fetch(
      isServer && !path.startsWith("http") ? `${apiOrigin()}${path}` : path,
      isServer
        ? {
            headers: {
              Accept: "application/json",
              cookie: await cookieHeader(),
            },
            cache: "no-store",
            signal: AbortSignal.timeout(8_000),
          }
        : {
            credentials: "include",
            headers: { Accept: "application/json" },
            cache: "no-store",
            signal: AbortSignal.timeout(8_000),
          },
    );
    if (!res.ok) {
      return { status: res.status, data: null };
    }
    const data = (await res.json()) as T;
    return { status: res.status, data };
  } catch {
    return { status: 503, data: null };
  }
}

export async function fetchEmployeePortalMe() {
  return portalFetch<EmployeePortalMe>(EMPLOYEE_PORTAL_API.me);
}

export async function fetchEmployeePortalAbsences() {
  return portalFetch<AttAbsence[]>(EMPLOYEE_PORTAL_API.absences);
}

export type PortalDeliveryQueue = {
  employee: { id: string; displayName: string } | null;
  rounds: Array<{
    id: string;
    date: string;
    driverLabel: string;
    status: string;
    shipmentCount: number;
    shipments: Array<{
      id: string;
      number: string;
      status: string;
      customerName: string | null;
    }>;
  }>;
  shipments: Array<{
    id: string;
    number: string;
    status: string;
    orderId: string;
    orderNumber: string | null;
    customerCode: string | null;
    customerName: string | null;
    roundDate: string | null;
    driverLabel: string | null;
    preferredDriver: string | null;
  }>;
};

export async function fetchPortalDeliveryQueue() {
  return portalFetch<PortalDeliveryQueue>(EMPLOYEE_PORTAL_API.deliveryQueue);
}

export type PortalPreparationQueue = {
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

export async function fetchPortalPreparationQueue() {
  return portalFetch<PortalPreparationQueue>(
    EMPLOYEE_PORTAL_API.preparationQueue,
  );
}

/** Caisses — fiche, historique et consignes du livreur connecté. */
export async function fetchPortalCrates(days?: number) {
  const url = days
    ? `${EMPLOYEE_PORTAL_API.crates}?days=${days}`
    : EMPLOYEE_PORTAL_API.crates;
  return portalFetch<CrateDriverDetail>(url);
}

export function submitPortalCrates(input: {
  date: string;
  smallDeposited: number;
  smallLoaded: number;
  largeDeposited: number;
  largeLoaded: number;
  vehicleId?: string;
  kmDriven?: number;
  fuelLiters?: number;
  fuelAmount?: number;
  notes?: string;
}): Promise<
  | { ok: true; status: number; data: CrateSheet }
  | { ok: false; status: number; message: string }
> {
  return portalPost<CrateSheet>(EMPLOYEE_PORTAL_API.crates, input);
}

/** D339 — ma feuille de préparation du jour (filtrée côté API sur le livreur connecté). */
export type PortalPreparationSheet = SalesPreparationSheet;

export type PortalPreparationConfirmLine = {
  orderId: string;
  productId: string;
  qty: number;
  observation?: string;
};

export type PortalPreparationConfirmReport = {
  date: string | null;
  prepared: Array<{
    orderId: string;
    number: string;
    worksheetId: string;
    worksheetNumber: string;
  }>;
  skipped: Array<{ orderId: string; number: string; reason: string }>;
};

export async function fetchPortalPreparationSheet(date?: string): Promise<{
  status: number;
  data: PortalPreparationSheet | null;
  message?: string;
}> {
  try {
    const qs = date?.trim() ? `?date=${encodeURIComponent(date.trim())}` : "";
    const res = await fetch(
      `${EMPLOYEE_PORTAL_API.preparationSheet}${qs}`,
      {
        credentials: "include",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    if (!res.ok) {
      let message = "Feuille de préparation indisponible.";
      try {
        const body = (await res.json()) as { message?: string };
        if (body.message) message = body.message;
      } catch {
        /* ignore */
      }
      return { status: res.status, data: null, message };
    }
    return {
      status: res.status,
      data: (await res.json()) as PortalPreparationSheet,
    };
  } catch {
    return { status: 503, data: null, message: "Réseau indisponible." };
  }
}

export async function confirmPortalPreparation(input: {
  date?: string;
  lines: PortalPreparationConfirmLine[];
}): Promise<
  | { ok: true; report: PortalPreparationConfirmReport }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(EMPLOYEE_PORTAL_API.preparationConfirm, {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ date: input.date, lines: input.lines }),
    });
    if (!res.ok) {
      let message = "Enregistrement impossible.";
      try {
        const body = (await res.json()) as { message?: string };
        if (body.message) message = body.message;
      } catch {
        /* ignore */
      }
      return { ok: false, status: res.status, message };
    }
    return {
      ok: true,
      report: (await res.json()) as PortalPreparationConfirmReport,
    };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export type PortalCreateAbsenceInput = {
  type: AttAbsenceType;
  startDate: string;
  endDate: string;
  reason?: string;
  notes?: string;
};

export type PortalPpeIssue = {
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
  notes: string | null;
  createdAt: string;
};

export function portalPpeStatusLabel(status: string): string {
  switch (status) {
    case "ISSUED":
      return "Remis";
    case "RETURNED":
      return "Restitué";
    case "LOST":
      return "Perdu";
    default:
      return status;
  }
}

export function portalPpeStatusTone(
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

export function portalPpeConditionLabel(condition: string): string {
  switch (condition) {
    case "NEW":
      return "Neuf";
    case "GOOD":
      return "Bon état";
    case "WORN":
      return "Usagé";
    default:
      return condition;
  }
}

export type PortalAdvanceInstallment = {
  id: string;
  seq: number;
  dueYm: string;
  amount: string;
  status: string;
  bulletinId: string | null;
  deductedAt: string | null;
};

export type PortalAdvance = {
  id: string;
  number: string;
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
  remaining: string;
  deducted: string;
  installments: PortalAdvanceInstallment[];
  createdAt: string;
};

export function portalAdvanceStatusLabel(status: string): string {
  switch (status) {
    case "REQUESTED":
      return "Demandée";
    case "APPROVED":
      return "Approuvée";
    case "REJECTED":
      return "Refusée";
    case "CANCELLED":
      return "Annulée";
    case "DISBURSED":
      return "Versée";
    case "CLOSED":
      return "Soldée";
    default:
      return status;
  }
}

export function portalAdvanceStatusTone(
  status: string,
): "success" | "warning" | "danger" | "neutral" {
  switch (status) {
    case "DISBURSED":
      return "warning";
    case "CLOSED":
    case "APPROVED":
      return "success";
    case "REJECTED":
    case "CANCELLED":
      return "danger";
    default:
      return "neutral";
  }
}

export async function fetchPortalAdvances() {
  return portalFetch<{ items: PortalAdvance[] }>(EMPLOYEE_PORTAL_API.advances);
}

async function portalPost<T>(
  path: string,
  body?: unknown,
): Promise<
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(path, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    if (!res.ok) {
      let message = "Opération impossible.";
      try {
        const parsed = (await res.json()) as { message?: string | string[] };
        if (Array.isArray(parsed.message)) message = parsed.message.join(", ");
        else if (parsed.message) message = parsed.message;
      } catch {
        /* ignore */
      }
      return { ok: false, status: res.status, message };
    }
    return { ok: true, status: res.status, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function requestPortalAdvance(input: {
  amount: number;
  installmentsCount: number;
  firstDueYm?: string;
  reason?: string;
  notes?: string;
}): Promise<
  | { ok: true; status: number; data: PortalAdvance }
  | { ok: false; status: number; message: string }
> {
  return portalPost<PortalAdvance>(EMPLOYEE_PORTAL_API.advances, input);
}

export function cancelPortalAdvance(
  id: string,
): Promise<
  | { ok: true; status: number; data: PortalAdvance }
  | { ok: false; status: number; message: string }
> {
  return portalPost<PortalAdvance>(
    `${EMPLOYEE_PORTAL_API.advances}/${encodeURIComponent(id)}/cancel`,
  );
}

export async function downloadPortalPpeDischarge(
  id: string,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  try {
    const res = await fetch(
      withDocSealMode(
        `${EMPLOYEE_PORTAL_API.ppe}/${encodeURIComponent(id)}/discharge/pdf`,
      ),
      { credentials: "include" },
    );
    if (!res.ok) {
      let message = "Téléchargement de la décharge impossible.";
      try {
        const body = (await res.json()) as { message?: string };
        if (body.message) message = body.message;
      } catch {
        /* ignore */
      }
      return { ok: false, status: res.status, message };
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
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function acknowledgePortalPpe(
  id: string,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  try {
    const res = await fetch(
      `${EMPLOYEE_PORTAL_API.ppe}/${encodeURIComponent(id)}/acknowledge`,
      {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
    if (!res.ok) {
      let message = "Validation impossible.";
      try {
        const body = (await res.json()) as { message?: string };
        if (body.message) message = body.message;
      } catch {
        /* ignore */
      }
      return { ok: false, status: res.status, message };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function downloadPortalBulletinPdf(
  id: string,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  try {
    const res = await fetch(
      withDocSealMode(
        `${EMPLOYEE_PORTAL_API.bulletins}/${encodeURIComponent(id)}/pdf`,
      ),
      { credentials: "include" },
    );
    if (!res.ok) {
      let message = "Téléchargement PDF impossible.";
      try {
        const body = (await res.json()) as { message?: string };
        if (body.message) message = body.message;
      } catch {
        /* ignore */
      }
      return { ok: false, status: res.status, message };
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      res.headers.get("Content-Disposition")?.match(/filename="?([^"]+)"?/)?.[1] ??
      `bulletin-${id}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function downloadPortalDocument(
  id: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(
      `${EMPLOYEE_PORTAL_API.documents}/${encodeURIComponent(id)}/download`,
      { credentials: "include", headers: { Accept: "application/json" } },
    );
    if (!res.ok) {
      let message = "Téléchargement impossible.";
      try {
        const body = (await res.json()) as { message?: string };
        if (body.message) message = body.message;
      } catch {
        /* ignore */
      }
      return { ok: false, message };
    }
    const body = (await res.json()) as { downloadUrl: string };
    window.open(body.downloadUrl, "_blank", "noopener,noreferrer");
    return { ok: true };
  } catch {
    return { ok: false, message: "Réseau indisponible." };
  }
}

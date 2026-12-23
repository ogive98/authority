/** Back-office messaging (`/api/v1/messaging`) — D340. */

import {
  formatIntlDate,
  formatIntlTime,
  type IntlLocaleInput,
} from "@/lib/i18n/format";

export const MESSAGING_PATH = "/messaging";

export type MessagingThreadKind = "EMPLOYEE" | "CUSTOMER";
export type MessagingSenderKind = "STAFF" | "EMPLOYEE" | "CUSTOMER";

export type MessagingThread = {
  id: string;
  kind: MessagingThreadKind;
  targetId: string;
  targetLabel: string;
  targetSubtitle: string | null;
  subject: string | null;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  lastSenderKind: MessagingSenderKind | null;
  unreadCount: number;
};

export type MessagingAttachment = {
  documentId: string;
  title: string;
  mime: string;
  size: string;
};

export type MessagingMessage = {
  id: string;
  senderKind: MessagingSenderKind;
  senderName: string | null;
  body: string;
  createdAt: string;
  attachment: MessagingAttachment | null;
};

export type MessagingRecipient = {
  id: string;
  label: string;
  subtitle: string | null;
};

type ApiFail = { ok: false; status: number; message: string };

async function parseFail(res: Response): Promise<ApiFail> {
  try {
    const body = (await res.json()) as { message?: unknown };
    return {
      ok: false,
      status: res.status,
      message:
        typeof body.message === "string"
          ? body.message
          : res.statusText || "Erreur",
    };
  } catch {
    return { ok: false, status: res.status, message: res.statusText || "Erreur" };
  }
}

async function request<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: true; data: T } | ApiFail> {
  try {
    const res = await fetch(path, {
      credentials: "include",
      headers: { Accept: "application/json", ...(init?.headers ?? {}) },
      cache: "no-store",
      ...init,
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function fetchMessagingThreads(opts?: {
  kind?: MessagingThreadKind;
  q?: string;
}): Promise<{ ok: true; data: { items: MessagingThread[] } } | ApiFail> {
  const params = new URLSearchParams();
  if (opts?.kind) params.set("kind", opts.kind);
  if (opts?.q?.trim()) params.set("q", opts.q.trim());
  const qs = params.toString();
  return request(`/api/v1/messaging/threads${qs ? `?${qs}` : ""}`);
}

export function fetchMessagingRecipients(
  kind: MessagingThreadKind,
): Promise<{ ok: true; data: { items: MessagingRecipient[] } } | ApiFail> {
  return request(
    `/api/v1/messaging/recipients?kind=${encodeURIComponent(kind)}`,
  );
}

export function createMessagingThread(input: {
  kind: MessagingThreadKind;
  employeeId?: string;
  customerId?: string;
  subject?: string;
}): Promise<{ ok: true; data: MessagingThread } | ApiFail> {
  return request("/api/v1/messaging/threads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function fetchMessagingMessages(
  threadId: string,
): Promise<{ ok: true; data: { items: MessagingMessage[] } } | ApiFail> {
  return request(
    `/api/v1/messaging/threads/${encodeURIComponent(threadId)}/messages`,
  );
}

export function sendMessagingMessage(
  threadId: string,
  body: string,
  attachmentDocumentId?: string | null,
): Promise<{ ok: true; data: MessagingMessage } | ApiFail> {
  return request(
    `/api/v1/messaging/threads/${encodeURIComponent(threadId)}/messages`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body,
        ...(attachmentDocumentId ? { attachmentDocumentId } : {}),
      }),
    },
  );
}

/** D341 — upload a local file, then attach its documentId to the next send. */
export async function uploadMessagingAttachment(
  threadId: string,
  file: File,
): Promise<{ ok: true; data: MessagingAttachment } | ApiFail> {
  const form = new FormData();
  form.set("file", file);
  try {
    const res = await fetch(
      `/api/v1/messaging/threads/${encodeURIComponent(threadId)}/attachments`,
      { method: "POST", credentials: "include", body: form },
    );
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as MessagingAttachment };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function fetchMessagingAttachmentUrl(
  threadId: string,
  messageId: string,
): Promise<{ ok: true; data: { downloadUrl: string } } | ApiFail> {
  return request(
    `/api/v1/messaging/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}/attachment`,
  );
}

export function markMessagingThreadRead(
  threadId: string,
): Promise<{ ok: true; data: { updated: number } } | ApiFail> {
  return request(
    `/api/v1/messaging/threads/${encodeURIComponent(threadId)}/read`,
    { method: "POST" },
  );
}

/** Human size for attachment chips (bytes as decimal string). */
export function formatAttachmentSize(size: string | number): string {
  const bytes = typeof size === "string" ? Number(size) : size;
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function fetchMessagingUnread(): Promise<
  { ok: true; data: { total: number } } | ApiFail
> {
  return request("/api/v1/messaging/unread");
}

export function messagingKindLabel(kind: MessagingThreadKind): string {
  return kind === "EMPLOYEE" ? "Employé" : "Client";
}

export function messagingKindTone(
  kind: MessagingThreadKind,
): "info" | "accent" {
  return kind === "EMPLOYEE" ? "info" : "accent";
}

/** HH:mm for today, dd/MM otherwise. */
export function messagingWhen(iso: string, locale: IntlLocaleInput = "fr"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (sameDay) {
    return formatIntlTime(d, locale, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }
  return formatIntlDate(d, locale, {
    day: "2-digit",
    month: "2-digit",
  });
}

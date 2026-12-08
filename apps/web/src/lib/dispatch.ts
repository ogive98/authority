/** D341 — envoi direct facture / GED / certificat (`/api/v1/dispatch`). */

import type { StatementSection } from "@/lib/customers";
import { withDocSealMode } from "./doc-seal-mode";

export const DISPATCH_PATH = "/dispatch";

export type DispatchChannel = "MESSAGING" | "EMAIL" | "WHATSAPP";

export type DispatchChannelResult = {
  channel: DispatchChannel;
  ok: boolean;
  message: string;
  code?: string;
  detail?: Record<string, unknown>;
};

export type DispatchResult = {
  documentId: string | null;
  filename: string | null;
  results: DispatchChannelResult[];
  whatsappUrls: string[];
};

export type DispatchFailure = { name: string; message: string };

export function dispatchFailures(
  result: DispatchChannelResult,
): DispatchFailure[] {
  const raw = result.detail?.failures;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as { name?: unknown; message?: unknown };
    if (typeof row.name !== "string" || typeof row.message !== "string") {
      return [];
    }
    return [{ name: row.name, message: row.message }];
  });
}

export type DispatchTarget =
  | { kind: "invoice"; id: string; label: string }
  | { kind: "credit-note"; id: string; label: string }
  | { kind: "document"; id: string; label: string }
  | {
      kind: "statement";
      id: string;
      label: string;
      from?: string | null;
      to?: string | null;
      section?: StatementSection | null;
    };

type ApiFail = { ok: false; status: number; message: string };

export const DISPATCH_CHANNELS: Array<{
  id: DispatchChannel;
  label: string;
  hint: string;
}> = [
  {
    id: "MESSAGING",
    label: "Messagerie portail",
    hint: "Message + pièce jointe dans la conversation du client",
  },
  {
    id: "EMAIL",
    label: "E-mail",
    hint: "SMTP de la société, PDF en pièce jointe",
  },
  {
    id: "WHATSAPP",
    label: "WhatsApp",
    hint: "Lien wa.me pré-rempli — le PDF reste dans la conversation",
  },
];

export function dispatchChannelLabel(channel: DispatchChannel): string {
  return DISPATCH_CHANNELS.find((c) => c.id === channel)?.label ?? channel;
}

async function parseFail(res: Response): Promise<ApiFail> {
  try {
    const body = (await res.json()) as {
      message?: unknown;
      code?: unknown;
    };
    const message =
      typeof body.message === "string"
        ? body.message
        : Array.isArray(body.message)
          ? body.message.join(", ")
          : typeof body.code === "string"
            ? body.code
            : res.statusText || "Erreur";
    return { ok: false, status: res.status, message };
  } catch {
    return { ok: false, status: res.status, message: res.statusText || "Erreur" };
  }
}

async function postDispatch(
  path: string,
  payload: Record<string, unknown>,
): Promise<{ ok: true; data: DispatchResult } | ApiFail> {
  try {
    const res = await fetch(withDocSealMode(`/api/v1${path}`), {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      cache: "no-store",
      body: JSON.stringify(payload),
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as DispatchResult };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function dispatchInvoice(
  invoiceId: string,
  input: { channels: DispatchChannel[]; message?: string },
): Promise<{ ok: true; data: DispatchResult } | ApiFail> {
  return postDispatch(
    `${DISPATCH_PATH}/invoices/${encodeURIComponent(invoiceId)}`,
    input,
  );
}

export function dispatchDocument(
  documentId: string,
  input: { channels: DispatchChannel[]; message?: string },
): Promise<{ ok: true; data: DispatchResult } | ApiFail> {
  return postDispatch(
    `${DISPATCH_PATH}/documents/${encodeURIComponent(documentId)}`,
    input,
  );
}

/** D354 — avoir émis (PDF serveur ou archive GED liée à la facture). */
export function dispatchCreditNote(
  creditNoteId: string,
  input: { channels: DispatchChannel[]; message?: string },
): Promise<{ ok: true; data: DispatchResult } | ApiFail> {
  return postDispatch(
    `${DISPATCH_PATH}/credit-notes/${encodeURIComponent(creditNoteId)}`,
    input,
  );
}

export function dispatchSalubrita(input: {
  packDate: string;
  customerIds: string[];
  channels: DispatchChannel[];
  message?: string;
}): Promise<{ ok: true; data: DispatchResult } | ApiFail> {
  return postDispatch(`${DISPATCH_PATH}/salubrita`, input);
}

/** D349 — relevé de compte client (PDF généré côté serveur puis envoyé). */
export function dispatchStatement(
  customerId: string,
  input: {
    channels: DispatchChannel[];
    message?: string;
    from?: string;
    to?: string;
    section?: StatementSection;
  },
): Promise<{ ok: true; data: DispatchResult } | ApiFail> {
  return postDispatch(
    `${DISPATCH_PATH}/customers/${encodeURIComponent(customerId)}/statement`,
    input,
  );
}

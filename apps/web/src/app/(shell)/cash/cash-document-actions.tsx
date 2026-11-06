"use client";

import { useState } from "react";
import { AOverflowMenu } from "@/components/a";
import {
  downloadCashDocument,
  printCashDocument,
  sendCashDocument,
  type CashDocumentKind,
} from "@/lib/cash";

const LABELS: Record<
  CashDocumentKind,
  { download: string; print: string; send: string; sent: string }
> = {
  collection: {
    download: "Télécharger le reçu",
    print: "Imprimer le reçu",
    send: "Envoyer le reçu par email",
    sent: "Reçu envoyé à",
  },
  disbursement: {
    download: "Télécharger l’ordre de virement",
    print: "Imprimer l’ordre de virement",
    send: "Envoyer l’ordre par email",
    sent: "Ordre envoyé à",
  },
};

/** Actions documentaires d'une ligne de caisse (PDF généré à la demande). */
export function CashDocumentActions({
  kind,
  id,
  status,
}: {
  kind: CashDocumentKind;
  id: string;
  status: "DRAFT" | "CONFIRMED";
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (status !== "CONFIRMED") {
    return (
      <span
        className="text-[length:var(--a-text-xs)] text-a-fg-subtle"
        title="Confirmez l’opération pour émettre le document."
      >
        —
      </span>
    );
  }

  async function run(task: () => Promise<{ ok: boolean; message?: string }>) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    setError(null);
    const res = await task();
    setBusy(false);
    if (!res.ok) {
      setError(res.message ?? "Action impossible.");
    }
  }

  async function onSend() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    setError(null);
    const res = await sendCashDocument(kind, id);
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNote(`${LABELS[kind].sent} ${res.data.sentTo}`);
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <AOverflowMenu
        label="Document"
        items={[
          {
            id: "download",
            label: LABELS[kind].download,
            disabled: busy,
            onSelect: () =>
              void run(() => downloadCashDocument(kind, id)),
          },
          {
            id: "print",
            label: LABELS[kind].print,
            disabled: busy,
            onSelect: () => void run(() => printCashDocument(kind, id)),
          },
          {
            id: "send",
            label: LABELS[kind].send,
            disabled: busy,
            onSelect: () => void onSend(),
          },
        ]}
      />
      {note ? (
        <p className="text-[length:var(--a-text-xs)] text-a-success">
          {note}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="text-[length:var(--a-text-xs)] text-a-danger"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

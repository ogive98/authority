"use client";

import { useState } from "react";
import { AOverflowMenu } from "@/components/a";
import {
  collectionDocumentLabels,
  disbursementDocumentLabels,
  downloadCashDocument,
  printCashDocument,
  sendCashDocument,
  type CashDocumentKind,
  type CashMethod,
} from "@/lib/cash";

/** Actions documentaires d'une ligne de caisse (PDF généré à la demande). */
export function CashDocumentActions({
  kind,
  id,
  status,
  method,
}: {
  kind: CashDocumentKind;
  id: string;
  status: "DRAFT" | "CONFIRMED";
  method: CashMethod;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const labels =
    kind === "collection"
      ? collectionDocumentLabels(method)
      : disbursementDocumentLabels(method);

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
    setNote(`${labels.sent} ${res.data.sentTo}`);
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <AOverflowMenu
        label="Document"
        items={[
          {
            id: "download",
            label: `Télécharger ${labels.article}${labels.action}`,
            disabled: busy,
            onSelect: () =>
              void run(() => downloadCashDocument(kind, id)),
          },
          {
            id: "print",
            label: `Imprimer ${labels.article}${labels.action}`,
            disabled: busy,
            onSelect: () => void run(() => printCashDocument(kind, id)),
          },
          {
            id: "send",
            label: `Envoyer ${labels.article}${labels.action} par email`,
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

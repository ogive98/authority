"use client";

import { useState } from "react";
import { AButton, AOverflowMenu } from "@/components/a";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";

export type DocumentActionMessage = {
  title: string;
  lines: string[];
};

export type DocumentActionsProps = {
  filename: string;
  rows: Array<Record<string, string | number | null | undefined>>;
  message: DocumentActionMessage;
  link?: string;
  withPrint?: boolean;
  withSend?: boolean;
  /** D341 — real dispatch (portail/e-mail/WhatsApp) instead of mailto links. */
  onDispatch?: () => void;
  dispatchLabel?: string;
};

function csvEscape(value: string): string {
  if (/[;"\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function toCsv(rows: DocumentActionsProps["rows"]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const lines = [headers.map(csvEscape).join(";")];
  for (const row of rows) {
    lines.push(
      headers
        .map((h) => csvEscape(String(row[h] ?? "")))
        .join(";"),
    );
  }
  return `﻿${lines.join("\r\n")}`;
}

export function DocumentActions({
  filename,
  rows,
  message,
  link,
  withPrint = true,
  withSend = true,
  onDispatch,
  dispatchLabel,
}: DocumentActionsProps) {
  const [copied, setCopied] = useState(false);

  function onPrint() {
    window.print();
  }

  function onExport() {
    const blob = new Blob([toCsv(rows)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const day = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `${filename}-${day}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function onCopyLink() {
    if (!link) return;
    const done = () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(done, () => undefined);
    } else {
      done();
    }
  }

  const body = `${message.title}\n${message.lines.join("\n")}`;
  const copyLinkItem = {
    id: "copy-link",
    label: copied ? "Lien copié" : "Copier le lien",
    onSelect: onCopyLink,
  };
  const sendItems = onDispatch
    ? [
        {
          id: "dispatch",
          label: dispatchLabel ?? "Envoyer au client…",
          onSelect: onDispatch,
        },
        ...(link ? [copyLinkItem] : []),
      ]
    : [
        {
          id: "email",
          label: "Envoyer par email",
          onSelect: () => {
            window.location.href = `mailto:?subject=${encodeURIComponent(
              message.title,
            )}&body=${encodeURIComponent(body)}`;
          },
        },
        {
          id: "whatsapp",
          label: "Envoyer par WhatsApp",
          onSelect: () => {
            window.open(
              `https://wa.me/?text=${encodeURIComponent(body)}`,
              "_blank",
              "noopener,noreferrer",
            );
          },
        },
        ...(link ? [copyLinkItem] : []),
      ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      {withPrint ? (
        <AButton type="button" size="sm" variant="ghost" onClick={onPrint}>
          {LAYOUT_ACTIONS.print}
        </AButton>
      ) : null}
      <AButton
        type="button"
        size="sm"
        variant="ghost"
        onClick={onExport}
        disabled={rows.length === 0}
      >
        {LAYOUT_ACTIONS.export}
      </AButton>
      {withSend ? <AOverflowMenu label="Envoyer" items={sendItems} /> : null}
    </div>
  );
}

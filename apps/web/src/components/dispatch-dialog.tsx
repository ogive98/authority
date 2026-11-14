"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import { AButton, ADialog } from "@/components/a";
import {
  DISPATCH_CHANNELS,
  dispatchChannelLabel,
  dispatchCreditNote,
  dispatchDocument,
  dispatchInvoice,
  dispatchStatement,
  type DispatchChannel,
  type DispatchResult,
  type DispatchTarget,
} from "@/lib/dispatch";
import { cn } from "@/lib/utils";

/**
 * D341 — envoi d'un document vers la conversation portail, l'e-mail serveur
 * et WhatsApp (lien). Les échecs par canal sont affichés sans bloquer les
 * autres canaux.
 */
export function DispatchDialog({
  open,
  onOpenChange,
  target,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: DispatchTarget | null;
}) {
  const [channels, setChannels] = useState<DispatchChannel[]>([
    "MESSAGING",
    "EMAIL",
  ]);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DispatchResult | null>(null);

  const targetId = target?.id ?? null;
  const targetSection = target?.kind === "statement" ? target.section ?? null : null;

  useEffect(() => {
    if (!open) return;
    setChannels(["MESSAGING", "EMAIL"]);
    setMessage("");
    setSending(false);
    setError(null);
    setResult(null);
  }, [open, targetId, targetSection]);

  function toggle(channel: DispatchChannel): void {
    setChannels((prev) =>
      prev.includes(channel)
        ? prev.filter((c) => c !== channel)
        : [...prev, channel],
    );
  }

  async function send(): Promise<void> {
    if (!target || channels.length === 0 || sending) return;
    setSending(true);
    setError(null);
    setResult(null);
    const input = {
      channels,
      ...(message.trim() ? { message: message.trim() } : {}),
    };
    const res =
      target.kind === "invoice"
        ? await dispatchInvoice(target.id, input)
        : target.kind === "credit-note"
          ? await dispatchCreditNote(target.id, input)
          : target.kind === "statement"
            ? await dispatchStatement(target.id, {
                ...input,
                ...(target.from ? { from: target.from } : {}),
                ...(target.to ? { to: target.to } : {}),
                ...(target.section ? { section: target.section } : {}),
              })
            : await dispatchDocument(target.id, input);
    setSending(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setResult(res.data);
  }

  return (
    <ADialog
      open={open}
      onOpenChange={onOpenChange}
      title="Envoyer au client"
      description={
        target?.label
          ? `${target.label} — conversation portail, e-mail et WhatsApp.`
          : "Conversation portail, e-mail et WhatsApp."
      }
      size="md"
      footer={
        result ? (
          <AButton
            type="button"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Fermer
          </AButton>
        ) : (
          <>
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={sending}
            >
              Annuler
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={sending || channels.length === 0}
              onClick={() => void send()}
            >
              {sending ? "Envoi…" : "Envoyer"}
            </AButton>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          {DISPATCH_CHANNELS.map((c) => {
            const checked = channels.includes(c.id);
            return (
              <label
                key={c.id}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-[var(--a-radius-sm)] border px-2.5 py-2",
                  checked
                    ? "border-a-accent/40 bg-a-surface-3"
                    : "border-a-border hover:bg-a-surface-3/60",
                )}
              >
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={checked}
                  onChange={() => toggle(c.id)}
                />
                <span className="min-w-0">
                  <span className="block text-[length:var(--a-text-sm)] font-medium">
                    {c.label}
                  </span>
                  <span className="block text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {c.hint}
                  </span>
                </span>
              </label>
            );
          })}
        </div>

        <div className="space-y-1">
          <label
            htmlFor="dispatch-message"
            className="text-[length:var(--a-text-sm)] text-a-fg-muted"
          >
            Message (optionnel)
          </label>
          <textarea
            id="dispatch-message"
            className="a-input min-h-20 w-full resize-none py-2"
            rows={3}
            maxLength={2000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Ajouté au message portail, à l’e-mail et au texte WhatsApp…"
          />
        </div>

        {error ? (
          <p role="alert" className="text-[length:var(--a-text-sm)] text-a-danger">
            {error}
          </p>
        ) : null}

        {result ? (
          <div className="space-y-2">
            <ul className="space-y-1.5">
              {result.results.map((r) => (
                <li
                  key={r.channel}
                  className="flex items-start gap-2 rounded-[var(--a-radius-sm)] border border-a-border bg-a-surface-2 px-2.5 py-2"
                >
                  {r.ok ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-a-success"
                      aria-hidden
                    />
                  ) : (
                    <XCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-a-danger"
                      aria-hidden
                    />
                  )}
                  <span className="min-w-0">
                    <span className="block text-[length:var(--a-text-xs)] font-medium">
                      {dispatchChannelLabel(r.channel)}
                    </span>
                    <span className="block text-[length:var(--a-text-xs)] text-a-fg-muted">
                      {r.message}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            {result.whatsappUrls.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {result.whatsappUrls.map((url, index) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-[var(--a-radius-sm)] bg-a-surface-3 px-2.5 py-1 text-[length:var(--a-text-xs)] font-medium hover:bg-a-surface-4"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    Ouvrir WhatsApp {result.whatsappUrls.length > 1 ? index + 1 : ""}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </ADialog>
  );
}

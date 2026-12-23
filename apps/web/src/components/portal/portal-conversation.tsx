"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { Paperclip, Send, X } from "lucide-react";
import {
  AButton,
  AEmptyState,
  AErrorState,
  APageBody,
  AScreenHeader,
  ASkeleton,
} from "@/components/a";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";

export type PortalConversationAttachment = {
  documentId: string;
  title: string;
  mime: string;
  size: string;
};

export type PortalConversationMessage = {
  id: string;
  senderKind: "STAFF" | "EMPLOYEE" | "CUSTOMER";
  senderName: string | null;
  body: string;
  createdAt: string;
  attachment?: PortalConversationAttachment | null;
};

type Conversation = {
  threadId: string | null;
  subject: string | null;
  messages: PortalConversationMessage[];
};

type Load =
  | { kind: "loading" }
  | { kind: "ready"; data: Conversation }
  | { kind: "error"; message: string };

function formatTime(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return formatIntlDateTime(d, locale, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatSize(size: string): string {
  const bytes = Number(size);
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { message?: unknown };
    if (typeof body.message === "string") return body.message;
  } catch {
    /* ignore */
  }
  return fallback;
}

/**
 * 1-à-1 conversation with the company (D340). Used by both portals; refreshes
 * every 15 s — no WebSocket, works through the static PWA.
 */
export function PortalConversation({
  kicker,
  title,
  description,
  ownKind,
  getUrl,
  sendUrl,
  uploadUrl,
  attachmentUrlBase,
  readUrl,
}: {
  kicker: string;
  title: string;
  description: string;
  ownKind: "EMPLOYEE" | "CUSTOMER";
  getUrl: string;
  sendUrl: string;
  uploadUrl: string;
  attachmentUrlBase: string;
  readUrl: string;
}) {
  const intl = useIntlLocale();
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [attachment, setAttachment] =
    useState<PortalConversationAttachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const markRead = useCallback(async () => {
    try {
      await fetch(readUrl, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      });
    } catch {
      /* read receipt is best-effort */
    }
  }, [readUrl]);

  const load = useCallback(
    async (silent: boolean) => {
      if (!silent) setState({ kind: "loading" });
      try {
        const res = await fetch(getUrl, {
          credentials: "include",
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (res.status === 401 || res.status === 403) {
          window.location.reload();
          return;
        }
        if (!res.ok) {
          setState({
            kind: "error",
            message: await readError(res, "Messagerie indisponible."),
          });
          return;
        }
        const data = (await res.json()) as Conversation;
        setState({ kind: "ready", data });
        if (data.threadId) void markRead();
      } catch {
        if (!silent) {
          setState({ kind: "error", message: "Réseau indisponible." });
        }
      }
    },
    [getUrl, markRead],
  );

  useEffect(() => {
    void load(false);
    const id = window.setInterval(() => void load(true), 15_000);
    return () => window.clearInterval(id);
  }, [load]);

  const count = state.kind === "ready" ? state.data.messages.length : 0;

  useEffect(() => {
    if (count === 0) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [count, state.kind]);

  async function send(): Promise<void> {
    const body = draft.trim();
    if ((!body && !attachment) || sending || uploading) return;
    setSending(true);
    setSendError(null);
    try {
      const res = await fetch(sendUrl, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          body,
          ...(attachment ? { attachmentDocumentId: attachment.documentId } : {}),
        }),
      });
      if (!res.ok) {
        setSendError(
          await readError(res, "Envoi impossible — réessayez."),
        );
        return;
      }
      setDraft("");
      setAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await load(true);
    } catch {
      setSendError("Réseau indisponible — réessayez.");
    } finally {
      setSending(false);
    }
  }

  async function pickAttachment(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || uploading) return;
    setUploading(true);
    setSendError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch(uploadUrl, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
        body: form,
      });
      if (!res.ok) {
        setSendError(
          await readError(res, "Envoi du fichier impossible — réessayez."),
        );
        return;
      }
      setAttachment((await res.json()) as PortalConversationAttachment);
    } catch {
      setSendError("Réseau indisponible — réessayez.");
    } finally {
      setUploading(false);
    }
  }

  async function downloadAttachment(
    m: PortalConversationMessage,
  ): Promise<void> {
    if (!m.attachment) return;
    try {
      const res = await fetch(
        `${attachmentUrlBase}/${encodeURIComponent(m.id)}/attachment`,
        { credentials: "include", headers: { Accept: "application/json" } },
      );
      if (!res.ok) {
        setSendError(await readError(res, "Téléchargement impossible."));
        return;
      }
      const data = (await res.json()) as { downloadUrl?: string };
      if (data.downloadUrl) {
        window.open(data.downloadUrl, "_blank", "noopener,noreferrer");
      }
    } catch {
      setSendError("Réseau indisponible — réessayez.");
    }
  }

  const messages = state.kind === "ready" ? state.data.messages : [];
  const subject = state.kind === "ready" ? state.data.subject : null;

  return (
    <>
      <AScreenHeader
        kicker={kicker}
        title={title}
        description={
          subject ? `${description} · ${subject}` : description
        }
      />
      <APageBody>
        {state.kind === "loading" ? (
          <div className="space-y-3">
            <ASkeleton className="h-16 w-full" />
            <ASkeleton className="h-16 w-2/3" />
            <ASkeleton className="h-24 w-full" />
          </div>
        ) : null}

        {state.kind === "error" ? (
          <AErrorState
            message={state.message}
            retryable
            onRetry={() => void load(false)}
          />
        ) : null}

        {state.kind === "ready" ? (
          <div className="flex min-h-[calc(100vh-14rem)] flex-col rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2">
            <div
              ref={scrollRef}
              className="a-ios-scroll min-h-0 flex-1 overflow-y-auto p-[var(--a-space-4)]"
              aria-live="polite"
            >
              {messages.length === 0 ? (
                <AEmptyState
                  title="Aucun message"
                  description="Écrivez votre premier message ci-dessous — votre interlocuteur le verra dans AUTHORITY."
                  canAct={false}
                />
              ) : (
                <div className="space-y-3">
                  {messages.map((m) => {
                    const own = m.senderKind === ownKind;
                    return (
                      <div
                        key={m.id}
                        className={cn(
                          "flex flex-col",
                          own ? "items-end" : "items-start",
                        )}
                      >
                        <div
                          className={cn(
                            "max-w-[85%] rounded-[var(--a-radius-md)] px-3 py-2 text-[length:var(--a-text-sm)]",
                            own
                              ? "bg-a-accent/15 text-a-fg"
                              : "bg-a-surface-4/70 text-a-fg",
                          )}
                        >
                          {m.body ? (
                            <p className="whitespace-pre-wrap break-words">
                              {m.body}
                            </p>
                          ) : null}
                          {m.attachment ? (
                            <button
                              type="button"
                              onClick={() => void downloadAttachment(m)}
                              title={`Télécharger ${m.attachment.title}`}
                              className={cn(
                                "flex max-w-full items-center gap-1.5 rounded-[var(--a-radius-sm)] border border-a-border bg-a-surface-2/70 px-2 py-1 text-left hover:bg-a-surface-3",
                                m.body ? "mt-1.5" : "",
                              )}
                            >
                              <Paperclip
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden
                              />
                              <span className="min-w-0 truncate text-[length:var(--a-text-xs)] font-medium">
                                {m.attachment.title}
                              </span>
                              <span className="shrink-0 text-[10px] text-a-fg-subtle">
                                {formatSize(m.attachment.size)}
                              </span>
                            </button>
                          ) : null}
                        </div>
                        <span className="mt-0.5 text-[10px] text-a-fg-subtle">
                          {own ? "Vous" : (m.senderName ?? "AUTHORITY")} ·{" "}
                          {formatTime(m.createdAt, intl)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            <div className="border-t border-a-border p-[var(--a-space-3)]">
              {sendError ? (
                <p className="mb-2 text-[length:var(--a-text-xs)] text-a-danger">
                  {sendError}
                </p>
              ) : null}
              {uploading || attachment ? (
                <div className="mb-2 flex w-fit max-w-full items-center gap-1.5 rounded-[var(--a-radius-sm)] border border-a-border bg-a-surface-3 px-2 py-1">
                  <Paperclip
                    className="h-3.5 w-3.5 shrink-0 text-a-fg-muted"
                    aria-hidden
                  />
                  <span className="min-w-0 max-w-[18rem] truncate text-[length:var(--a-text-xs)] font-medium">
                    {uploading ? "Envoi du fichier…" : (attachment?.title ?? "")}
                  </span>
                  {attachment ? (
                    <span className="shrink-0 text-[10px] text-a-fg-subtle">
                      {formatSize(attachment.size)}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setAttachment(null);
                      if (fileInputRef.current) {
                        fileInputRef.current.value = "";
                      }
                    }}
                    className="a-action-quiet rounded p-0.5 text-a-fg-muted hover:bg-a-surface-4 hover:text-a-fg"
                    aria-label="Retirer la pièce jointe"
                    title="Retirer la pièce jointe"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              ) : null}
              <div className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => void pickAttachment(e)}
                  aria-label="Joindre un fichier"
                />
                <AButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={uploading || sending}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Joindre un fichier"
                  title="Joindre un fichier"
                >
                  <Paperclip className="h-4 w-4" aria-hidden />
                </AButton>
                <textarea
                  className="a-input min-h-11 flex-1 resize-none py-2"
                  rows={2}
                  maxLength={4000}
                  value={draft}
                  placeholder={
                    attachment
                      ? "Ajouter un commentaire (facultatif)…"
                      : "Écrire un message…"
                  }
                  aria-label="Votre message"
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
                <AButton
                  type="button"
                  size="sm"
                  disabled={(!draft.trim() && !attachment) || sending || uploading}
                  onClick={() => void send()}
                >
                  <Send className="h-4 w-4" aria-hidden />
                  {sending ? "Envoi…" : "Envoyer"}
                </AButton>
              </div>
              <p className="mt-1.5 text-[10px] text-a-fg-subtle">
                Entrée pour envoyer · Maj+Entrée pour un retour à la ligne
              </p>
            </div>
          </div>
        ) : null}
      </APageBody>
    </>
  );
}

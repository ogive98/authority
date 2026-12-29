"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { Paperclip, Search, Send, SquarePen, X } from "lucide-react";
import {
  ABadge,
  AButton,
  ACombobox,
  ADialog,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AInput,
  APageBody,
  AScreenHeader,
  ASkeleton,
  type AComboboxOption,
} from "@/components/a";
import { useMeGrants } from "@/hooks/use-me-grants";
import {
  createMessagingThread,
  fetchMessagingAttachmentUrl,
  fetchMessagingMessages,
  fetchMessagingRecipients,
  fetchMessagingThreads,
  formatAttachmentSize,
  markMessagingThreadRead,
  messagingKindLabel,
  messagingKindTone,
  messagingWhen,
  sendMessagingMessage,
  uploadMessagingAttachment,
  type MessagingAttachment,
  type MessagingMessage,
  type MessagingRecipient,
  type MessagingThread,
  type MessagingThreadKind,
} from "@/lib/messaging";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlTime } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";

type ThreadFilter = "ALL" | MessagingThreadKind;

type ListLoad =
  | { kind: "loading" }
  | { kind: "ready"; items: MessagingThread[] }
  | { kind: "error"; status: number; message: string };

type MsgLoad =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; items: MessagingMessage[] }
  | { kind: "error"; message: string };

const FILTERS: Array<{ key: ThreadFilter; label: string }> = [
  { key: "ALL", label: "Tous" },
  { key: "EMPLOYEE", label: "Employés" },
  { key: "CUSTOMER", label: "Clients" },
];

function formatTime(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return formatIntlTime(d, locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function MessagingPage() {
  const locale = useIntlLocale();
  const { grants } = useMeGrants();
  const canRead = grants === null || grants.has("messaging.read");
  const canWrite = grants === null || grants.has("messaging.write");
  const denied = grants !== null && !canRead;

  const [filter, setFilter] = useState<ThreadFilter>("ALL");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [list, setList] = useState<ListLoad>({ kind: "loading" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<MsgLoad>({ kind: "idle" });
  const [reloadTick, setReloadTick] = useState(0);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<MessagingAttachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [newKind, setNewKind] = useState<MessagingThreadKind>("EMPLOYEE");
  const [recipients, setRecipients] = useState<MessagingRecipient[] | null>(
    null,
  );
  const [recipientLabel, setRecipientLabel] = useState("");
  const [recipientId, setRecipientId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(query), 300);
    return () => window.clearTimeout(id);
  }, [query]);

  const loadThreads = useCallback(
    async (silent: boolean) => {
      if (!silent) setList({ kind: "loading" });
      const res = await fetchMessagingThreads({
        kind: filter === "ALL" ? undefined : filter,
        q: debounced,
      });
      if (res.ok) {
        setList({ kind: "ready", items: res.data.items });
        return;
      }
      if (silent) return;
      setList({ kind: "error", status: res.status, message: res.message });
    },
    [filter, debounced],
  );

  useEffect(() => {
    if (!canRead) return;
    void loadThreads(false);
    const id = window.setInterval(() => {
      if (!document.hidden) void loadThreads(true);
    }, 30_000);
    return () => window.clearInterval(id);
  }, [canRead, loadThreads]);

  const selected =
    list.kind === "ready"
      ? (list.items.find((t) => t.id === selectedId) ?? null)
      : null;

  const clearUnread = useCallback((threadId: string) => {
    setList((prev) =>
      prev.kind === "ready"
        ? {
            kind: "ready",
            items: prev.items.map((t) =>
              t.id === threadId ? { ...t, unreadCount: 0 } : t,
            ),
          }
        : prev,
    );
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setMsgs({ kind: "idle" });
      return;
    }
    let alive = true;
    setMsgs({ kind: "loading" });
    setDraft("");
    setAttachment(null);
    setSendError(null);

    async function load(silent: boolean) {
      const res = await fetchMessagingMessages(selectedId!);
      if (!alive) return;
      if (!res.ok) {
        if (!silent) {
          setMsgs({ kind: "error", message: res.message });
        }
        return;
      }
      setMsgs({ kind: "ready", items: res.data.items });
      if (res.data.items.some((m) => m.senderKind !== "STAFF")) {
        void markMessagingThreadRead(selectedId!);
        clearUnread(selectedId!);
      }
    }

    void load(false);
    const id = window.setInterval(() => {
      if (!document.hidden) void load(true);
    }, 10_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [selectedId, clearUnread, reloadTick]);

  const messageCount = msgs.kind === "ready" ? msgs.items.length : 0;

  useEffect(() => {
    if (messageCount === 0) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messageCount, msgs.kind]);

  async function send(): Promise<void> {
    const body = draft.trim();
    if ((!body && !attachment) || !selectedId || sending || !canWrite) return;
    setSending(true);
    setSendError(null);
    const res = await sendMessagingMessage(
      selectedId,
      body,
      attachment?.documentId,
    );
    setSending(false);
    if (!res.ok) {
      setSendError(res.message);
      return;
    }
    setDraft("");
    setAttachment(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setMsgs((prev) =>
      prev.kind === "ready"
        ? prev.items.some((m) => m.id === res.data.id)
          ? prev
          : { kind: "ready", items: [...prev.items, res.data] }
        : prev,
    );
    void loadThreads(true);
  }

  async function pickAttachment(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !selectedId || uploading) return;
    setUploading(true);
    setSendError(null);
    const res = await uploadMessagingAttachment(selectedId, file);
    setUploading(false);
    if (!res.ok) {
      setSendError(res.message);
      return;
    }
    setAttachment(res.data);
  }

  async function downloadAttachment(m: MessagingMessage): Promise<void> {
    if (!selectedId || !m.attachment) return;
    const res = await fetchMessagingAttachmentUrl(selectedId, m.id);
    if (!res.ok) {
      setSendError(res.message);
      return;
    }
    window.open(res.data.downloadUrl, "_blank", "noopener,noreferrer");
  }

  function openDialog(): void {
    setNewKind("EMPLOYEE");
    setRecipients(null);
    setRecipientLabel("");
    setRecipientId(null);
    setSubject("");
    setCreateError(null);
    setDialogOpen(true);
  }

  useEffect(() => {
    if (!dialogOpen) return;
    let alive = true;
    setRecipients(null);
    void fetchMessagingRecipients(newKind).then((res) => {
      if (!alive) return;
      if (res.ok) setRecipients(res.data.items);
      else {
        setRecipients([]);
        setCreateError(res.message);
      }
    });
    return () => {
      alive = false;
    };
  }, [dialogOpen, newKind]);

  const recipientOptions = useMemo<AComboboxOption[]>(() => {
    const all = recipients ?? [];
    const q = recipientId ? "" : recipientLabel.trim().toLowerCase();
    const rows = q
      ? all.filter(
          (r) =>
            r.label.toLowerCase().includes(q) ||
            (r.subtitle ?? "").toLowerCase().includes(q),
        )
      : all;
    return rows.slice(0, 50).map((r) => ({
      id: r.id,
      label: r.label,
      hint: r.subtitle ?? undefined,
    }));
  }, [recipients, recipientLabel, recipientId]);

  async function create(): Promise<void> {
    if (!recipientId || creating || !canWrite) return;
    setCreating(true);
    setCreateError(null);
    const res = await createMessagingThread({
      kind: newKind,
      ...(newKind === "EMPLOYEE"
        ? { employeeId: recipientId }
        : { customerId: recipientId }),
      ...(subject.trim() ? { subject: subject.trim() } : {}),
    });
    setCreating(false);
    if (!res.ok) {
      setCreateError(res.message);
      return;
    }
    setDialogOpen(false);
    setFilter("ALL");
    setQuery("");
    setDebounced("");
    setSelectedId(res.data.id);
  }

  if (denied) {
    return (
      <div data-constitution="" className="flex min-h-full flex-col">
        <AScreenHeader kicker="Back-office" title="Messagerie" />
        <APageBody>
          <AForbiddenState message="Permission messaging.read requise pour ouvrir la messagerie." />
        </APageBody>
      </div>
    );
  }

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Back-office"
        title="Messagerie"
        description="Conversations internes avec les employés et les clients — visibles dans leurs portails."
        actions={
          canWrite ? (
            <AButton type="button" size="sm" onClick={openDialog}>
              <SquarePen className="h-4 w-4" aria-hidden />
              Nouvelle conversation
            </AButton>
          ) : undefined
        }
      />
      <APageBody>
        <div className="grid gap-3 md:grid-cols-[minmax(17rem,21rem)_minmax(0,1fr)]">
          <section
            className="flex min-h-0 flex-col rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2"
            aria-label="Conversations"
          >
            <div className="space-y-2 border-b border-a-border p-2.5">
              <div className="flex items-center gap-1">
                {FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setFilter(f.key)}
                    className={cn(
                      "a-action-quiet rounded-[var(--a-radius-sm)] px-2.5 py-1 text-[length:var(--a-text-xs)] font-medium",
                      filter === f.key
                        ? "bg-a-surface-4 text-a-fg"
                        : "text-a-fg-muted hover:bg-a-surface-3",
                    )}
                    aria-pressed={filter === f.key}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-a-fg-subtle"
                  strokeWidth={1.5}
                  aria-hidden
                />
                <AInput
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Nom, matricule, code client, sujet…"
                  aria-label="Rechercher une conversation"
                  className="w-full pl-7"
                />
              </div>
            </div>

            <div className="a-ios-scroll max-h-[60vh] min-h-24 flex-1 overflow-y-auto">
              {list.kind === "loading" ? (
                <div className="space-y-2 p-2.5">
                  <ASkeleton className="h-12 w-full" />
                  <ASkeleton className="h-12 w-full" />
                  <ASkeleton className="h-12 w-full" />
                </div>
              ) : null}

              {list.kind === "error" ? (
                <div className="p-3">
                  <AErrorState
                    message={list.message}
                    retryable={list.status !== 403}
                    onRetry={() => void loadThreads(false)}
                  />
                </div>
              ) : null}

              {list.kind === "ready" && list.items.length === 0 ? (
                <div className="p-3">
                  <AEmptyState
                    title="Aucune conversation"
                    description={
                      canWrite
                        ? "Démarrez une conversation avec un employé ou un client."
                        : "Aucun échange pour ce filtre."
                    }
                    canAct={false}
                  />
                </div>
              ) : null}

              {list.kind === "ready" ? (
                <ul>
                  {list.items.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(t.id)}
                        className={cn(
                          "flex w-full flex-col gap-1 border-b border-a-line/40 px-3 py-2.5 text-left",
                          selectedId === t.id
                            ? "bg-a-surface-3"
                            : "hover:bg-a-surface-3/60",
                        )}
                        aria-current={selectedId === t.id ? "true" : undefined}
                      >
                        <span className="flex items-center gap-2">
                          <ABadge tone={messagingKindTone(t.kind)}>
                            {messagingKindLabel(t.kind)}
                          </ABadge>
                          <span className="min-w-0 flex-1 truncate text-[length:var(--a-text-sm)] font-medium">
                            {t.targetLabel}
                          </span>
                          <span className="text-[10px] text-a-fg-subtle">
                            {messagingWhen(t.lastMessageAt, locale)}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-[length:var(--a-text-xs)] text-a-fg-muted">
                            {t.subject ? `${t.subject} · ` : ""}
                            {t.lastMessagePreview ?? "Aucun message"}
                          </span>
                          {t.unreadCount > 0 ? (
                            <span className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-a-danger px-1 text-[9px] font-medium text-white">
                              {t.unreadCount > 9 ? "9+" : t.unreadCount}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </section>

          <section
            className="flex min-h-[28rem] flex-col rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2"
            aria-label="Conversation"
          >
            {!selected ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <AEmptyState
                  title="Sélectionnez une conversation"
                  description="Les échanges avec vos employés et clients apparaissent ici."
                  canAct={false}
                />
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 border-b border-a-border px-3 py-2.5">
                  <ABadge tone={messagingKindTone(selected.kind)}>
                    {messagingKindLabel(selected.kind)}
                  </ABadge>
                  <span className="text-[length:var(--a-text-sm)] font-medium">
                    {selected.targetLabel}
                  </span>
                  {selected.targetSubtitle ? (
                    <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      {selected.targetSubtitle}
                    </span>
                  ) : null}
                  {selected.subject ? (
                    <span className="ml-auto max-w-[50%] truncate text-[length:var(--a-text-xs)] text-a-fg-muted">
                      {selected.subject}
                    </span>
                  ) : null}
                </div>

                <div className="a-ios-scroll max-h-[52vh] min-h-56 flex-1 overflow-y-auto p-3">
                  {msgs.kind === "loading" ? (
                    <div className="space-y-2">
                      <ASkeleton className="h-10 w-2/3" />
                      <ASkeleton className="ml-auto h-10 w-1/2" />
                      <ASkeleton className="h-10 w-3/5" />
                    </div>
                  ) : null}

                  {msgs.kind === "error" ? (
                    <AErrorState
                      message={msgs.message}
                      retryable
                      onRetry={() => setReloadTick((t) => t + 1)}
                    />
                  ) : null}

                  {msgs.kind === "ready" && msgs.items.length === 0 ? (
                    <p className="py-8 text-center text-[length:var(--a-text-sm)] text-a-fg-muted">
                      Aucun message — écrivez le premier.
                    </p>
                  ) : null}

                  {msgs.kind === "ready" && msgs.items.length > 0 ? (
                    <div className="space-y-3">
                      {msgs.items.map((m) => {
                        const own = m.senderKind === "STAFF";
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
                                "max-w-[80%] rounded-[var(--a-radius-md)] px-3 py-2 text-[length:var(--a-text-sm)]",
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
                                    {formatAttachmentSize(m.attachment.size)}
                                  </span>
                                </button>
                              ) : null}
                            </div>
                            <span className="mt-0.5 text-[10px] text-a-fg-subtle">
                              {own
                                ? (m.senderName ?? "Vous")
                                : (m.senderName ??
                                  selected.targetLabel)}{" "}
                              · {formatTime(m.createdAt, locale)}
                            </span>
                          </div>
                        );
                      })}
                      <div ref={bottomRef} />
                    </div>
                  ) : null}
                </div>

                {canWrite ? (
                  <div className="border-t border-a-border p-3">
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
                          {uploading
                            ? "Envoi du fichier…"
                            : (attachment?.title ?? "")}
                        </span>
                        {attachment ? (
                          <span className="shrink-0 text-[10px] text-a-fg-subtle">
                            {formatAttachmentSize(attachment.size)}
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
                        disabled={
                          (!draft.trim() && !attachment) || sending || uploading
                        }
                        onClick={() => void send()}
                      >
                        <Send className="h-4 w-4" aria-hidden />
                        {sending ? "Envoi…" : "Envoyer"}
                      </AButton>
                    </div>
                  </div>
                ) : (
                  <p className="border-t border-a-border px-3 py-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
                    Lecture seule — permission messaging.write requise pour
                    répondre.
                  </p>
                )}
              </>
            )}
          </section>
        </div>
      </APageBody>

      <ADialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Nouvelle conversation"
        description="Choisissez un employé ou un client avec accès portail."
        size="md"
        footer={
          <>
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setDialogOpen(false)}
            >
              Annuler
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={!recipientId || creating}
              onClick={() => void create()}
            >
              {creating ? "Création…" : "Ouvrir la conversation"}
            </AButton>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center gap-1">
            {(["EMPLOYEE", "CUSTOMER"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setNewKind(k);
                  setRecipientId(null);
                  setRecipientLabel("");
                }}
                className={cn(
                  "a-action-quiet rounded-[var(--a-radius-sm)] px-2.5 py-1 text-[length:var(--a-text-xs)] font-medium",
                  newKind === k
                    ? "bg-a-surface-4 text-a-fg"
                    : "text-a-fg-muted hover:bg-a-surface-3",
                )}
                aria-pressed={newKind === k}
              >
                {k === "EMPLOYEE" ? "Employé" : "Client"}
              </button>
            ))}
          </div>

          <ACombobox
            label="Destinataire"
            valueId={recipientId}
            displayValue={recipientLabel}
            onDisplayChange={(text) => {
              setRecipientLabel(text);
              setRecipientId(null);
            }}
            onSelect={(opt) => {
              setRecipientId(opt.id);
              setRecipientLabel(opt.label);
            }}
            options={recipientOptions}
            loading={recipients === null}
            placeholder={
              newKind === "EMPLOYEE"
                ? "Rechercher un employé…"
                : "Rechercher un client…"
            }
            emptyText={
              recipients !== null && recipients.length === 0
                ? newKind === "EMPLOYEE"
                  ? "Aucun employé avec compte portail actif."
                  : "Aucun client avec accès portail actif."
                : "Aucune proposition"
            }
          />

          <div className="space-y-1">
            <label
              htmlFor="messaging-subject"
              className="text-[length:var(--a-text-sm)] text-a-fg-muted"
            >
              Sujet (optionnel)
            </label>
            <AInput
              id="messaging-subject"
              value={subject}
              maxLength={160}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Ex. Consignes de préparation"
              className="w-full"
            />
          </div>

          {createError ? (
            <p className="text-[length:var(--a-text-xs)] text-a-danger">
              {createError}
            </p>
          ) : null}
        </div>
      </ADialog>
    </div>
  );
}

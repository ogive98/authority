"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  APageBody,
  AScreenHeader,
  ASkeleton,
  AFilterBar,
  AInput,
  ASoftTable,
  ASoftThead,
  ASoftTr,
  ASoftTh,
  ASoftTd,
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
} from "@/components/a";
import { softSelect } from "@/lib/d294-ui";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime } from "@/lib/i18n/format";
import { fetchCompanyUsers, type CompanyUser } from "@/lib/users";
import {
  downloadAuditCsv,
  exportAuditCsv,
  fetchAuditEvents,
  type AuditEvent,
  type AuditFilters,
} from "@/lib/audit";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; events: AuditEvent[]; nextCursor: string | null }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type Draft = {
  action: string;
  entityType: string;
  actorUserId: string;
  from: string;
  to: string;
  take: number;
};

const EMPTY_DRAFT: Draft = {
  action: "",
  entityType: "",
  actorUserId: "",
  from: "",
  to: "",
  take: 50,
};

const TONES: Record<string, "neutral" | "success" | "warning" | "danger" | "info"> = {
  create: "info",
  confirm: "success",
  approve: "success",
  delete: "danger",
  reset: "warning",
};

function actionTone(action: string) {
  const suffix = action.split(".").pop() ?? "";
  return TONES[suffix] ?? "neutral";
}

function toFilters(draft: Draft, cursor?: string): AuditFilters {
  return {
    action: draft.action.trim() || undefined,
    entityType: draft.entityType.trim() || undefined,
    actorUserId: draft.actorUserId || undefined,
    from: draft.from ? new Date(draft.from).toISOString() : undefined,
    to: draft.to ? new Date(`${draft.to}T23:59:59`).toISOString() : undefined,
    take: draft.take,
    cursor,
  };
}

function when(iso: string, locale: string): string {
  return formatIntlDateTime(iso, locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export default function AuditPage() {
  const locale = useIntlLocale();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [applied, setApplied] = useState<Draft>(EMPTY_DRAFT);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [users, setUsers] = useState<CompanyUser[]>([]);

  const load = useCallback(async (filters: Draft) => {
    setState({ kind: "loading" });
    const res = await fetchAuditEvents(toFilters(filters));
    if (!res.ok) {
      setState(
        res.status === 403
          ? { kind: "forbidden", message: res.message }
          : { kind: "error", message: res.message },
      );
      return;
    }
    setState({
      kind: "ok",
      events: res.data.events,
      nextCursor: res.data.nextCursor,
    });
  }, []);

  useEffect(() => {
    void load(applied);
  }, [applied, load]);

  useEffect(() => {
    let cancelled = false;
    void fetchCompanyUsers().then((res) => {
      if (!cancelled && res.ok) setUsers(res.data.items);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function loadMore() {
    if (state.kind !== "ok" || !state.nextCursor) return;
    setLoadingMore(true);
    const res = await fetchAuditEvents(toFilters(applied, state.nextCursor));
    setLoadingMore(false);
    if (!res.ok) {
      setExportError(res.message);
      return;
    }
    setState({
      kind: "ok",
      events: [...state.events, ...res.data.events],
      nextCursor: res.data.nextCursor,
    });
  }

  async function onExport() {
    setExporting(true);
    setExportError(null);
    const res = await exportAuditCsv(toFilters(applied));
    setExporting(false);
    if (!res.ok) {
      setExportError(res.message);
      return;
    }
    downloadAuditCsv(res.data);
  }

  const events = state.kind === "ok" ? state.events : [];
  const description =
    state.kind === "ok"
      ? `${events.length} événement${events.length > 1 ? "s" : ""}${state.nextCursor ? " (page partielle)" : ""}`
      : "Journal d'audit de la société";

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Audit"
        title="Journal d'audit"
        description={description}
        more={
          <div className="flex items-center gap-2">
            <Link
              href="/shield/audit"
              className="text-[length:var(--a-text-sm)] text-a-accent hover:underline"
            >
              Vérifier l’intégrité
            </Link>
            <AButton
              variant="secondary"
              onClick={() => void onExport()}
              disabled={exporting || state.kind === "forbidden"}
            >
              {exporting ? "Export…" : "Exporter CSV"}
            </AButton>
          </div>
        }
      />
      <APageBody>
        <AFilterBar
          search={
            <AInput
              placeholder="Action (ex. cash.)"
              aria-label="Action"
              value={draft.action}
              onChange={(e) => setDraft({ ...draft, action: e.target.value })}
            />
          }
          filters={
            <>
              <AInput
                placeholder="Type d'entité"
                aria-label="Type d'entité"
                value={draft.entityType}
                onChange={(e) =>
                  setDraft({ ...draft, entityType: e.target.value })
                }
              />
              <select
                className={softSelect}
                aria-label="Acteur"
                value={draft.actorUserId}
                onChange={(e) =>
                  setDraft({ ...draft, actorUserId: e.target.value })
                }
              >
                <option value="">Tous les acteurs</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.displayName}
                  </option>
                ))}
              </select>
              <AInput
                type="date"
                aria-label="Du"
                value={draft.from}
                onChange={(e) => setDraft({ ...draft, from: e.target.value })}
              />
              <AInput
                type="date"
                aria-label="Au"
                value={draft.to}
                onChange={(e) => setDraft({ ...draft, to: e.target.value })}
              />
              <select
                className={softSelect}
                aria-label="Taille de page"
                value={draft.take}
                onChange={(e) =>
                  setDraft({ ...draft, take: Number(e.target.value) })
                }
              >
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
              </select>
            </>
          }
          utilities={
            <>
              <AButton
                variant="secondary"
                onClick={() => {
                  setDraft(EMPTY_DRAFT);
                  setApplied(EMPTY_DRAFT);
                }}
              >
                Réinitialiser
              </AButton>
              <AButton onClick={() => setApplied({ ...draft })}>
                Appliquer
              </AButton>
            </>
          }
        />

        {exportError ? (
          <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {exportError}
          </p>
        ) : null}

        {state.kind === "loading" ? (
          <ASkeleton />
        ) : state.kind === "forbidden" ? (
          <AForbiddenState message={state.message} />
        ) : state.kind === "error" ? (
          <AErrorState
            message={state.message}
            retryable
            onRetry={() => void load(applied)}
          />
        ) : events.length === 0 ? (
          <AEmptyState
            title="Aucun événement"
            description="Aucune trace ne correspond à ces filtres."
          />
        ) : (
          <>
            <ASoftTable className="min-w-[64rem]">
              <ASoftThead>
                <tr>
                  <ASoftTh>Date</ASoftTh>
                  <ASoftTh>Action</ASoftTh>
                  <ASoftTh>Entité</ASoftTh>
                  <ASoftTh>Acteur</ASoftTh>
                  <ASoftTh>Appareil / IP</ASoftTh>
                  <ASoftTh>Mode</ASoftTh>
                  <ASoftTh>Corrélation</ASoftTh>
                </tr>
              </ASoftThead>
              <tbody>
                {events.map((event) => (
                  <ASoftTr key={event.id}>
                    <ASoftTd className="a-mono text-a-fg-subtle">
                      {when(event.occurredAt, locale)}
                    </ASoftTd>
                    <ASoftTd>
                      <ABadge tone={actionTone(event.action)}>
                        {event.action}
                      </ABadge>
                    </ASoftTd>
                    <ASoftTd className="a-mono">
                      {event.entityType
                        ? `${event.entityType}${event.entityId ? ` · ${event.entityId.slice(0, 8)}` : ""}`
                        : "—"}
                    </ASoftTd>
                    <ASoftTd>{event.actorName ?? event.actorUserId ?? "—"}</ASoftTd>
                    <ASoftTd className="text-a-fg-muted">
                      {[event.device, event.ip].filter(Boolean).join(" · ") || "—"}
                    </ASoftTd>
                    <ASoftTd>{event.mode ?? "—"}</ASoftTd>
                    <ASoftTd className="a-mono text-a-fg-subtle">
                      {event.correlationId
                        ? event.correlationId.slice(0, 8)
                        : "—"}
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
            {state.nextCursor ? (
              <div className="flex justify-center">
                <AButton
                  variant="secondary"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                >
                  {loadingMore ? "Chargement…" : "Charger plus"}
                </AButton>
              </div>
            ) : null}
          </>
        )}
      </APageBody>
    </div>
  );
}

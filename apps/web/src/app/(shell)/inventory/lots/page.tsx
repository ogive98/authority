"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import {
  AButton,
  AEmptyState,
  AErrorState,
  AFilterBar,
  AForbiddenState,
  AInput,
  AListUtilities,
  AOverflowMenu,
  APagination,
  APageBody,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  AStatusBanner,
  ATabs,
} from "@/components/a";
import { DocumentActions } from "@/components/document-actions";
import { LotAdjustDrawer } from "@/components/inventory/lot-adjust-drawer";
import {
  LotStatusBadge,
  LotStatusConfirm,
  lotStatusLabel,
  lotStatusItems,
  type LotStatusRequest,
} from "@/components/inventory/lot-status";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { useUiT } from "@/lib/i18n/route-labels";
import {
  formatIntlDate,
  formatIntlDecimal,
  formatIntlNumber,
} from "@/lib/i18n/format";
import { fetchLots, type InventoryLot } from "@/lib/inventory";
import { softSelect } from "@/lib/d294-ui";
import { usePrefsStore } from "@/stores/prefs-store";

const STATUS_FILTERS = [
  { id: "all", label: "Tous" },
  { id: "OPEN", label: "Ouverts" },
  { id: "QUARANTINE", label: "Quarantaine" },
  { id: "CLOSED", label: "Clos" },
] as const;

const PAGE_SIZES = [25, 50, 100] as const;

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: InventoryLot[]; nextCursor: string | null }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string; detail: string };

/** DLC stockée en date seule : on lit le jour calendaire local, sans décalage UTC. */
function dlcDay(dlc: string): string {
  return `${dlc.slice(0, 10)}T00:00:00`;
}

function dlcUrgency(dlc: string | null): "none" | "expired" | "soon" | "ok" {
  if (!dlc) return "none";
  const end = new Date(`${dlc.slice(0, 10)}T23:59:59`).getTime();
  if (Number.isNaN(end)) return "none";
  const days = Math.floor((end - Date.now()) / 86_400_000);
  if (days < 0) return "expired";
  if (days <= 3) return "soon";
  return "ok";
}

export default function InventoryLotsPage() {
  const router = useRouter();
  const locale = useIntlLocale();
  const { t } = useUiT();
  const density = usePrefsStore((s) => s.density);
  const searchRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState<{ key: string; stack: (string | null)[] }>({
    key: "",
    stack: [null],
  });
  const [actionError, setActionError] = useState<string | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<InventoryLot | null>(null);
  const [statusRequest, setStatusRequest] = useState<LotStatusRequest | null>(
    null,
  );

  const queryKey = `${appliedQ}|${statusFilter}|${pageSize}`;
  const stack = page.key === queryKey ? page.stack : [null];
  const cursor = stack[stack.length - 1] ?? null;
  const pageIndex = stack.length;
  const filtersActive = appliedQ !== "" || statusFilter !== "all";

  const load = useCallback(async () => {
    const request = requestRef.current + 1;
    requestRef.current = request;
    setState({ kind: "loading" });
    const res = await fetchLots({
      q: appliedQ || undefined,
      status: statusFilter,
      limit: pageSize,
      cursor: cursor ?? undefined,
    });
    if (request !== requestRef.current) return;
    if (!res.ok) {
      if (res.status === 403) {
        setState({ kind: "forbidden", message: res.message });
        return;
      }
      setState({
        kind: "error",
        message: res.message,
        detail: `HTTP ${res.status}${res.code ? ` · ${res.code}` : ""}`,
      });
      return;
    }
    setState({
      kind: "ok",
      items: res.data.items,
      nextCursor: res.data.nextCursor,
    });
  }, [appliedQ, statusFilter, pageSize, cursor]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const next = q.trim();
    const timer = setTimeout(() => setAppliedQ(next), 300);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const editing =
        tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable;
      if (e.key === "/" && !editing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        router.push("/inventory/lots/nouveau");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  function clearFilters() {
    setQ("");
    setAppliedQ("");
    setStatusFilter("all");
    setPage({ key: "", stack: [null] });
  }

  function goNext(nextCursor: string | null) {
    if (!nextCursor) return;
    setPage({ key: queryKey, stack: [...stack, nextCursor] });
  }

  function goPrevious() {
    if (stack.length <= 1) return;
    setPage({ key: queryKey, stack: stack.slice(0, -1) });
  }

  const items = state.kind === "ok" ? state.items : [];
  const nextCursor = state.kind === "ok" ? state.nextCursor : null;
  const rowHeight =
    density === "compact" ? 36 : density === "spacious" ? 52 : 44;

  const countLabel = [
    `${t("Lots affichés")} : ${formatIntlNumber(items.length, locale)}`,
    `${t("page")} ${pageIndex}`,
    nextCursor ? t("page suivante disponible") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        compact
        sticky
        title="Lots"
        primary={
          <AButton asChild size="sm">
            <Link href="/inventory/lots/nouveau">Nouveau lot</Link>
          </AButton>
        }
        more={
          <div className="flex flex-wrap items-center gap-2">
            {items.length > 0 ? (
              <DocumentActions
                filename="lots"
                rows={items.map((l) => ({
                  lot: l.lotCode,
                  entrepot: l.warehouseCode,
                  sku: l.productSku ?? "",
                  produit: l.productName ?? "",
                  stock: l.qtyOnHand,
                  disponible: l.available,
                  dlc: l.dlc ?? "",
                  statut: lotStatusLabel(l.status),
                }))}
                message={{
                  title: "Lots AUTHORITY",
                  lines: items
                    .slice(0, 20)
                    .map(
                      (l) =>
                        `${l.lotCode} · ${l.productSku ?? l.productName ?? "—"} · ${lotStatusLabel(l.status)} · DLC ${l.dlc ?? "—"}`,
                    ),
                }}
              />
            ) : null}
            <AOverflowMenu
              items={[
                {
                  id: "inventory",
                  label: t("Inventaire"),
                  onSelect: () => router.push("/inventory"),
                },
                {
                  id: "certificat",
                  label: t("Certificat de salubrité"),
                  onSelect: () => router.push("/inventory/certificat-salubrite"),
                },
              ]}
            />
          </div>
        }
      />

      <AFilterBar
        className="sticky top-[var(--pagehead-h)] z-[var(--a-z-sticky)] border-b border-[color:var(--border-subtle)] bg-[var(--surface-raised)]"
        search={
          <AInput
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Lot, SKU, produit…"
            aria-label="Recherche"
          />
        }
        filters={
          <ATabs
            ariaLabel="Filtrer par statut"
            value={statusFilter}
            onValueChange={setStatusFilter}
            items={STATUS_FILTERS.map((chip) => ({
              id: chip.id,
              label: chip.label,
            }))}
          />
        }
        utilities={<AListUtilities onFilter={() => setAppliedQ(q.trim())} />}
      />

      <APageBody className="flex-1">
        {actionError ? (
          <AStatusBanner
            tone="danger"
            title="L’action n’a pas abouti"
            description={actionError}
          />
        ) : null}

        {state.kind === "loading" ? (
          <div
            className="a-underlay overflow-hidden rounded-[var(--r-panel)]"
            aria-busy="true"
            aria-label={t("Chargement")}
          >
            <div className="flex h-[var(--thead-h)] items-center gap-6 border-b border-[color:var(--border-subtle)] px-3">
              <ASkeleton className="h-3 w-24" />
              <ASkeleton className="h-3 w-48" />
              <ASkeleton className="h-3 w-16" />
              <ASkeleton className="ml-auto h-3 w-20" />
            </div>
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-6 border-b border-[color:var(--border-subtle)] px-3 last:border-b-0"
                style={{ height: rowHeight }}
              >
                <ASkeleton className="h-3 w-24" />
                <ASkeleton className="h-3 w-48" />
                <ASkeleton className="h-3 w-16" />
                <ASkeleton className="ml-auto h-3 w-20" />
              </div>
            ))}
          </div>
        ) : null}

        {state.kind === "forbidden" ? (
          <AForbiddenState
            message={`${t(
              "La permission inventory.read est nécessaire pour afficher les lots.",
            )} ${t(
              "Un administrateur de votre société peut l’accorder depuis Rôles et permissions.",
            )}`}
          />
        ) : null}

        {state.kind === "error" ? (
          <AErrorState
            message={state.message}
            detail={state.detail}
            retryable
            onRetry={() => void load()}
          />
        ) : null}

        {state.kind === "ok" && items.length === 0 ? (
          filtersActive ? (
            <AEmptyState
              title="Aucun résultat"
              description="Aucun lot ne correspond à la recherche et aux filtres actifs."
              actionLabel="Effacer les filtres"
              onAction={clearFilters}
            />
          ) : (
            <AEmptyState
              title="Aucun lot"
              description="Créez un lot avec son code et sa DLC pour les produits suivis par lot."
              actionLabel="Créer un lot"
              onAction={() => router.push("/inventory/lots/nouveau")}
            />
          )
        ) : null}

        {items.length > 0 ? (
          <ASoftTable className="min-w-[64rem]" aria-label={t("Lots")}>
            <ASoftThead>
              <ASoftTr>
                <ASoftTh>Lot</ASoftTh>
                <ASoftTh>Produit</ASoftTh>
                <ASoftTh>Entrepôt</ASoftTh>
                <ASoftTh numeric>Qté</ASoftTh>
                <ASoftTh>DLC</ASoftTh>
                <ASoftTh>Statut</ASoftTh>
                <ASoftTh className="text-right">Actions</ASoftTh>
              </ASoftTr>
            </ASoftThead>
            <tbody>
              {items.map((lot) => {
                const urgency = dlcUrgency(lot.dlc);
                const signal = urgency === "expired" || urgency === "soon";
                return (
                  <ASoftTr
                    key={lot.id}
                    onClick={() => router.push(`/inventory/lots/${lot.id}`)}
                  >
                    <ASoftTd>
                      <Link
                        href={`/inventory/lots/${lot.id}`}
                        className="a-mono font-medium text-[color:var(--link)] hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {lot.lotCode}
                      </Link>
                    </ASoftTd>
                    <ASoftTd>
                      <div className="truncate">
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          {lot.productSku ?? "—"}
                        </span>
                        <span className="ml-1.5">{lot.productName ?? "—"}</span>
                      </div>
                    </ASoftTd>
                    <ASoftTd className="a-mono">{lot.warehouseCode}</ASoftTd>
                    <ASoftTd numeric>
                      {formatIntlDecimal(lot.qtyOnHand, locale)}
                      <span className="ml-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        {lot.productUom ?? "kg"}
                      </span>
                    </ASoftTd>
                    <ASoftTd>
                      <span
                        className={
                          signal
                            ? "a-signal-text inline-flex items-center gap-1 font-medium"
                            : undefined
                        }
                      >
                        {signal ? (
                          <AlertTriangle className="size-3" aria-hidden />
                        ) : null}
                        {lot.dlc
                          ? formatIntlDate(dlcDay(lot.dlc), locale, {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                            })
                          : "—"}
                      </span>
                    </ASoftTd>
                    <ASoftTd>
                      <LotStatusBadge status={lot.status} />
                    </ASoftTd>
                    <ASoftTd onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <AButton
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setAdjustTarget(lot)}
                        >
                          Ajuster
                        </AButton>
                        <AOverflowMenu
                          items={[
                            {
                              id: "fiche",
                              label: t("Ouvrir la fiche"),
                              onSelect: () =>
                                router.push(`/inventory/lots/${lot.id}`),
                            },
                            ...lotStatusItems(lot, t, setStatusRequest),
                          ]}
                        />
                      </div>
                    </ASoftTd>
                  </ASoftTr>
                );
              })}
            </tbody>
          </ASoftTable>
        ) : null}
      </APageBody>

      {state.kind === "ok" ? (
        <div
          data-constitution=""
          className="a-list-footer sticky bottom-0 z-[var(--a-z-sticky)]"
        >
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            {countLabel}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="lots-page-size"
              className="text-[length:var(--a-text-xs)] text-a-fg-muted"
            >
              Lignes
            </label>
            <select
              id="lots-page-size"
              className={softSelect}
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <APagination
              previousDisabled={pageIndex <= 1}
              nextDisabled={!nextCursor}
              onPrevious={goPrevious}
              onNext={() => goNext(nextCursor)}
            />
          </div>
        </div>
      ) : null}

      <LotAdjustDrawer
        lot={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onAdjusted={() => {
          setAdjustTarget(null);
          setActionError(null);
          void load();
        }}
        onError={setActionError}
      />

      <LotStatusConfirm
        request={statusRequest}
        onClose={() => setStatusRequest(null)}
        onChanged={() => {
          setActionError(null);
          void load();
        }}
        onError={setActionError}
      />
    </div>
  );
}
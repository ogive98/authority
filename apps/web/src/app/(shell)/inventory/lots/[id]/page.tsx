"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import {
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AOverflowMenu,
  APageBody,
  APageSection,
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
import { formatIntlDate, formatIntlDateTime, formatIntlDecimal } from "@/lib/i18n/format";
import { useUiT } from "@/lib/i18n/route-labels";
import {
  fetchBalances,
  fetchLot,
  fetchMovements,
  type InventoryLot,
  type InventoryMovement,
} from "@/lib/inventory";

const MOVEMENT_LABELS: Record<string, string> = {
  ADJUST: "Ajustement",
  RESERVE: "Réservation",
  RELEASE: "Libération",
  ISSUE: "Sortie",
};

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; lot: InventoryLot }
  | { kind: "forbidden"; message: string }
  | { kind: "missing" }
  | { kind: "error"; message: string; detail: string };

type MovesState =
  | { kind: "loading" }
  | { kind: "ok"; items: InventoryMovement[] }
  | { kind: "error"; message: string };

function dlcDay(dlc: string): string {
  return `${dlc.slice(0, 10)}T00:00:00`;
}

function dlcSignal(dlc: string | null): boolean {
  if (!dlc) return false;
  const end = new Date(`${dlc.slice(0, 10)}T23:59:59`).getTime();
  if (Number.isNaN(end)) return false;
  return end - Date.now() <= 3 * 86_400_000;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-[color:var(--border-subtle)] py-2 last:border-b-0">
      <dt className="shrink-0 text-[length:var(--a-text-xs)] text-a-fg-muted">
        {label}
      </dt>
      <dd className="min-w-0 truncate text-right text-[length:var(--a-text-sm)] text-a-fg">
        {children}
      </dd>
    </div>
  );
}

function SummaryCell({
  label,
  value,
  unit,
  signal,
}: {
  label: string;
  value: string;
  unit?: string;
  signal?: boolean;
}) {
  return (
    <div>
      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">{label}</p>
      <p
        className={
          signal
            ? "a-signal-text a-tabular mt-1 inline-flex items-center gap-1 text-[length:var(--fs-section)] font-semibold"
            : "a-tabular mt-1 text-[length:var(--fs-section)] font-semibold text-a-fg"
        }
      >
        {signal ? <AlertTriangle className="size-3.5" aria-hidden /> : null}
        {value}
        {unit ? (
          <span className="ml-1 text-[length:var(--a-text-xs)] font-normal text-a-fg-subtle">
            {unit}
          </span>
        ) : null}
      </p>
    </div>
  );
}

export default function InventoryLotFichePage() {
  const params = useParams();
  const router = useRouter();
  const locale = useIntlLocale();
  const { t } = useUiT();
  const id = typeof params.id === "string" ? params.id : "";

  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [moves, setMoves] = useState<MovesState>({ kind: "loading" });
  const [tab, setTab] = useState("fiche");
  const [actionError, setActionError] = useState<string | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<InventoryLot | null>(null);
  const [statusRequest, setStatusRequest] = useState<LotStatusRequest | null>(
    null,
  );

  const loadMovements = useCallback(async (lot: InventoryLot) => {
    setMoves({ kind: "loading" });
    const balances = await fetchBalances(lot.productSku ?? undefined);
    if (!balances.ok) {
      setMoves({ kind: "error", message: balances.message });
      return;
    }
    const balance = balances.data.items.find(
      (b) => b.warehouseId === lot.warehouseId && b.productId === lot.productId,
    );
    if (!balance) {
      setMoves({ kind: "ok", items: [] });
      return;
    }
    const res = await fetchMovements({ balanceId: balance.id, limit: 100 });
    if (!res.ok) {
      setMoves({ kind: "error", message: res.message });
      return;
    }
    setMoves({
      kind: "ok",
      items: res.items.filter((m) => m.lotId === lot.id),
    });
  }, []);

  const load = useCallback(async () => {
    if (!id) {
      setState({ kind: "error", message: "Identifiant manquant.", detail: "" });
      return;
    }
    setState({ kind: "loading" });
    const res = await fetchLot(id);
    if (!res.ok) {
      if (res.status === 403) {
        setState({ kind: "forbidden", message: res.message });
        return;
      }
      if (res.status === 404) {
        setState({ kind: "missing" });
        return;
      }
      setState({
        kind: "error",
        message: res.message,
        detail: `HTTP ${res.status}${res.code ? ` · ${res.code}` : ""}`,
      });
      return;
    }
    setState({ kind: "ok", lot: res.data });
    void loadMovements(res.data);
  }, [id, loadMovements]);

  useEffect(() => {
    void load();
  }, [load]);

  const lot = state.kind === "ok" ? state.lot : null;
  const movements = moves.kind === "ok" ? moves.items : [];
  const uom = lot?.productUom ?? "kg";

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        compact
        sticky
        title={lot?.lotCode ?? "Lot"}
        status={lot ? <LotStatusBadge status={lot.status} /> : null}
        primary={
          lot ? (
            <AButton
              type="button"
              size="sm"
              onClick={() => setAdjustTarget(lot)}
            >
              Ajuster
            </AButton>
          ) : null
        }
        more={
          <div className="flex flex-wrap items-center gap-2">
            {lot ? (
              <DocumentActions
                filename={`lot-${lot.lotCode}`}
                rows={[
                  {
                    lot: lot.lotCode,
                    entrepot: lot.warehouseCode,
                    sku: lot.productSku ?? "",
                    produit: lot.productName ?? "",
                    stock: lot.qtyOnHand,
                    reserve: lot.qtyReserved,
                    disponible: lot.available,
                    dlc: lot.dlc ?? "",
                    statut: lotStatusLabel(lot.status),
                  },
                ]}
                message={{
                  title: `Lot ${lot.lotCode}`,
                  lines: [
                    `${lot.productSku ?? "—"} · ${lot.productName ?? "—"}`,
                    `${t("Entrepôt")} ${lot.warehouseCode}`,
                    `${t("En stock")} ${lot.qtyOnHand} ${uom} · ${t("Disponible")} ${lot.available} ${uom}`,
                    `DLC ${lot.dlc ?? "—"} · ${lotStatusLabel(lot.status)}`,
                  ],
                }}
              />
            ) : null}
            <AOverflowMenu
              items={[
                {
                  id: "list",
                  label: t("Retour à la liste"),
                  onSelect: () => router.push("/inventory/lots"),
                },
                ...(lot ? lotStatusItems(lot, t, setStatusRequest) : []),
              ]}
            />
          </div>
        }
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
          <div className="space-y-5" aria-busy="true" aria-label={t("Chargement")}>
            <ASkeleton className="h-[76px] w-full" />
            <ASkeleton className="h-4 w-48" />
            <div className="grid gap-5 md:grid-cols-2">
              <ASkeleton className="h-40 w-full" />
              <ASkeleton className="h-40 w-full" />
            </div>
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

        {state.kind === "missing" ? (
          <AEmptyState
            title="Lot introuvable"
            description="Ce lot n’existe plus ou n’appartient pas à la société active."
            actionLabel="Retour à la liste"
            onAction={() => router.push("/inventory/lots")}
          />
        ) : null}

        {state.kind === "error" ? (
          <AErrorState
            message={state.message}
            detail={state.detail || undefined}
            retryable
            onRetry={() => void load()}
          />
        ) : null}

        {lot ? (
          <div className="space-y-5">
            <div data-constitution="" className="a-summary-band">
              <SummaryCell
                label={t("En stock")}
                value={formatIntlDecimal(lot.qtyOnHand, locale)}
                unit={uom}
              />
              <SummaryCell
                label={t("Réservé")}
                value={formatIntlDecimal(lot.qtyReserved, locale)}
                unit={uom}
              />
              <SummaryCell
                label={t("Disponible")}
                value={formatIntlDecimal(lot.available, locale)}
                unit={uom}
              />
              <SummaryCell
                label="DLC"
                value={
                  lot.dlc
                    ? formatIntlDate(dlcDay(lot.dlc), locale, {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                      })
                    : "—"
                }
                signal={dlcSignal(lot.dlc)}
              />
            </div>

            <ATabs
              variant="underline"
              ariaLabel="Sections de la fiche lot"
              value={tab}
              onValueChange={setTab}
              items={[
                { id: "fiche", label: "Fiche" },
                { id: "mouvements", label: "Mouvements" },
              ]}
            />

            {tab === "fiche" ? (
              <div className="grid gap-5 md:grid-cols-2">
                <APageSection bare title="Emplacement">
                  <dl>
                    <Row label={t("Entrepôt")}>
                      <span className="a-mono">{lot.warehouseCode}</span>
                      <span className="ml-1.5">{lot.warehouseName}</span>
                    </Row>
                    <Row label={t("Produit")}>
                      <span className="a-mono">{lot.productSku ?? "—"}</span>
                      <span className="ml-1.5">{lot.productName ?? "—"}</span>
                    </Row>
                    <Row label={t("Unité")}>{uom}</Row>
                  </dl>
                </APageSection>

                <APageSection bare title="Lot">
                  <dl>
                    <Row label={t("Code lot")}>
                      <span className="a-mono">{lot.lotCode}</span>
                    </Row>
                    <Row label={t("Statut")}>
                      <LotStatusBadge status={lot.status} />
                    </Row>
                    <Row label={t("Créé le")}>
                      {formatIntlDateTime(lot.createdAt, locale, {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })}
                    </Row>
                    <Row label={t("Mis à jour le")}>
                      {formatIntlDateTime(lot.updatedAt, locale, {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })}
                    </Row>
                  </dl>
                </APageSection>
              </div>
            ) : null}

            {tab === "mouvements" ? (
              <APageSection
                bare
                title="Historique des mouvements"
                action={
                  <AButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void loadMovements(lot)}
                  >
                    Actualiser
                  </AButton>
                }
              >
                {moves.kind === "loading" ? (
                  <ASkeleton className="h-32 w-full" />
                ) : null}
                {moves.kind === "error" ? (
                  <AErrorState
                    message={moves.message}
                    retryable
                    onRetry={() => void loadMovements(lot)}
                  />
                ) : null}
                {moves.kind === "ok" && movements.length === 0 ? (
                  <AEmptyState
                    title="Aucun mouvement"
                    description="Aucun mouvement n’est encore enregistré pour ce lot."
                    actionLabel="Ajuster le lot"
                    onAction={() => setAdjustTarget(lot)}
                  />
                ) : null}
                {movements.length > 0 ? (
                  <ASoftTable
                    className="min-w-[52rem]"
                    aria-label={t("Historique des mouvements")}
                  >
                    <ASoftThead>
                      <ASoftTr>
                        <ASoftTh>Date</ASoftTh>
                        <ASoftTh>Type</ASoftTh>
                        <ASoftTh numeric>Qté</ASoftTh>
                        <ASoftTh numeric>Solde SKU après</ASoftTh>
                        <ASoftTh>Motif</ASoftTh>
                        <ASoftTh>Référence</ASoftTh>
                      </ASoftTr>
                    </ASoftThead>
                    <tbody>
                      {movements.map((m) => {
                        const qty = Number(m.qty);
                        return (
                          <ASoftTr key={m.id}>
                            <ASoftTd className="a-tabular">
                              {formatIntlDateTime(m.createdAt, locale, {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                                hour12: false,
                              })}
                            </ASoftTd>
                            <ASoftTd>
                              {t(MOVEMENT_LABELS[m.type] ?? m.type)}
                            </ASoftTd>
                            <ASoftTd numeric>
                              {qty > 0 ? "+" : ""}
                              {formatIntlDecimal(m.qty, locale)}
                            </ASoftTd>
                            <ASoftTd numeric>
                              {formatIntlDecimal(m.onHandAfter, locale)}
                            </ASoftTd>
                            <ASoftTd>
                              <div className="truncate">
                                {m.reason === "lot.create"
                                  ? t("Création du lot")
                                  : (m.reason ?? "—")}
                              </div>
                            </ASoftTd>
                            <ASoftTd className="a-mono text-a-fg-subtle">
                              {m.refType
                                ? `${m.refType}${m.refId ? ` · ${m.refId.slice(0, 8)}` : ""}`
                                : "—"}
                            </ASoftTd>
                          </ASoftTr>
                        );
                      })}
                    </tbody>
                  </ASoftTable>
                ) : null}
              </APageSection>
            ) : null}

            <div>
              <AButton asChild size="sm" variant="secondary">
                <Link href="/inventory/lots">
                  <ArrowLeft className="size-3.5" aria-hidden />
                  Retour à la liste
                </Link>
              </AButton>
            </div>
          </div>
        ) : null}
      </APageBody>

      <LotAdjustDrawer
        lot={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onAdjusted={(updated) => {
          setAdjustTarget(null);
          setActionError(null);
          setState({ kind: "ok", lot: updated });
          void loadMovements(updated);
        }}
        onError={setActionError}
      />

      <LotStatusConfirm
        request={statusRequest}
        onClose={() => setStatusRequest(null)}
        onChanged={(updated) => {
          setActionError(null);
          setState({ kind: "ok", lot: updated });
        }}
        onError={setActionError}
      />
    </div>
  );
}
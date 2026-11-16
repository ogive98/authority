"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";
import {
  AKpiCard,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  ATabs,
} from "@/components/a";
import {
  BarList,
  ColumnChart,
  DonutChart,
  GaugeChart,
  HeatmapChart,
  TrendChart,
} from "@/components/analytics/charts";
import { AnalyticsSection } from "@/components/analytics/analytics-visibility";
import type {
  AnalyticsGranularity,
  AnalyticsLoadState,
  DeliveryStats,
  FinanceStats,
  FuelStats,
  InventoryStats,
  ProcurementStats,
  SalesStats,
} from "@/lib/analytics";
import {
  deltaLabel,
  deltaTone,
  downloadCsv,
  formatBucket,
  formatDate,
  formatDays,
  formatHours,
  formatInt,
  formatMoney,
  formatPct,
  formatQty,
} from "@/lib/analytics-format";

const FINANCE_TABS = [
  { id: "encaissements", label: "Encaissements" },
  { id: "encours", label: "Encours" },
  { id: "debiteurs", label: "Débiteurs" },
];

const INVENTORY_TABS = [
  { id: "rotation", label: "Rotation" },
  { id: "dlc", label: "DLC" },
  { id: "entrepots", label: "Entrepôts" },
];

const DELIVERY_TABS = [
  { id: "volumes", label: "Volumes" },
  { id: "delais", label: "Délais" },
  { id: "heatmap", label: "Créneaux" },
];

const PROCUREMENT_TABS = [
  { id: "montants", label: "Montants" },
  { id: "fournisseurs", label: "Fournisseurs" },
  { id: "familles", label: "Familles" },
];

export const WEEKDAY_LABELS = [
  "Lun",
  "Mar",
  "Mer",
  "Jeu",
  "Ven",
  "Sam",
  "Dim",
];

const AGING_LABELS: Record<string, string> = {
  notDue: "Non échu",
  d1_30: "1–30 jours",
  d31_60: "31–60 jours",
  d61_90: "61–90 jours",
  d90plus: "90 jours et +",
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Espèces",
  BANK_TRANSFER: "Virement",
  CARD: "Carte",
  CHEQUE: "Chèque",
  BILL_OF_EXCHANGE: "Traite",
  OTHER: "Autre",
};

const PO_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Brouillon",
  SUBMITTED: "Soumis",
  APPROVED: "Approuvé",
  SENT: "Envoyé",
  CONFIRMED: "Confirmé",
  PARTIAL: "Partiel",
  RECEIVED: "Reçu",
  CANCELLED: "Annulé",
};

const SHIPMENT_STATUS_LABELS: Record<string, string> = {
  READY: "Prêt",
  ASSIGNED: "Assigné",
  OUT: "En route",
  DELIVERED: "Livré",
  FAILED: "Échec",
};

function ModuleLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="text-[length:var(--a-text-xs)] font-medium text-a-accent underline-offset-2 hover:underline"
    >
      {label}
    </Link>
  );
}

function ExportButton({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <AButton type="button" size="sm" variant="outline" onClick={onClick} disabled={disabled}>
      Exporter CSV
    </AButton>
  );
}

function stateMessage<T>(
  state: AnalyticsLoadState<T>,
  onRetry: () => void,
): { kind: "loading" } | { kind: "error"; node: ReactNode } | { kind: "ok"; data: T } {
  if (state.kind === "loading" || state.kind === "idle") {
    return { kind: "loading" };
  }
  if (state.kind === "forbidden") {
    return { kind: "error", node: <AForbiddenState message={state.message} /> };
  }
  if (state.kind === "error") {
    return {
      kind: "error",
      node: <AErrorState message={state.message} retryable onRetry={onRetry} />,
    };
  }
  return { kind: "ok", data: state.data };
}

/* ------------------------------------------------------------------ */
/* Aperçu global                                                       */
/* ------------------------------------------------------------------ */

export type OverviewPanelProps = {
  fuel: FuelStats | null;
  sales: SalesStats | null;
  finance: FinanceStats | null;
  inventory: InventoryStats | null;
  delivery: DeliveryStats | null;
  procurement: ProcurementStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
  loading: boolean;
  onTab: (id: string) => void;
};

export function OverviewPanel({
  fuel,
  sales,
  finance,
  inventory,
  delivery,
  procurement,
  granularity,
  locale,
  loading,
  onTab,
}: OverviewPanelProps) {
  const money = (value: number | undefined) =>
    loading ? "…" : value == null ? "—" : formatMoney(value, locale);
  const int = (value: number | undefined) =>
    loading ? "…" : value == null ? "—" : formatInt(value, locale);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="CA HT confirmé"
          value={money(sales?.kpis.revenueTnd)}
          delta={
            sales
              ? `${formatInt(sales.kpis.orders, locale)} commandes`
              : undefined
          }
        />
        <AKpiCard
          label="Encaissé"
          value={money(finance?.kpis.collectedTnd)}
          delta={
            finance
              ? `${formatInt(finance.kpis.paymentCount, locale)} règlements`
              : undefined
          }
        />
        <AKpiCard
          label="Encours clients"
          value={money(finance?.kpis.outstandingTnd)}
          delta={
            finance
              ? `${formatInt(finance.kpis.overdueCount, locale)} en retard`
              : undefined
          }
          deltaTone={finance && finance.kpis.overdueCount > 0 ? "warning" : "neutral"}
        />
        <AKpiCard
          label="Achats engagés"
          value={money(procurement?.kpis.orderedTnd)}
          delta={
            procurement
              ? `${formatInt(procurement.kpis.poCount, locale)} commandes`
              : undefined
          }
        />
        <AKpiCard
          label="Sorties de stock"
          value={loading ? "…" : formatQty(inventory?.kpis.issuesQty ?? 0, locale)}
          delta={
            inventory
              ? `${formatDays(inventory.kpis.coverageDays, locale)} de couverture`
              : undefined
          }
        />
        <AKpiCard
          label="DLC sous 7 jours"
          value={loading ? "…" : formatQty(inventory?.kpis.dlc7Qty ?? 0, locale)}
          delta={
            inventory
              ? `${formatInt(inventory.kpis.dormantCount, locale)} produits dormants`
              : undefined
          }
          deltaTone={inventory && inventory.kpis.dlc7Qty > 0 ? "warning" : "neutral"}
        />
        <AKpiCard
          label="Livraisons réussies"
          value={int(delivery?.kpis.delivered)}
          delta={
            delivery
              ? `${formatInt(delivery.kpis.failed, locale)} échecs`
              : undefined
          }
          deltaTone={delivery && delivery.kpis.failed > 0 ? "warning" : "neutral"}
        />
        <AKpiCard
          label="Ponctualité livraison"
          value={formatPct(delivery?.kpis.onTimeRate ?? null, locale)}
          delta={
            delivery
              ? `${formatInt(delivery.kpis.shipments, locale)} expéditions`
              : undefined
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection
          title="Chiffre d'affaires"
          description="Commandes confirmées sur la période."
          action={<ModuleLink href="/sales" label="Ouvrir Ventes" />}
        >
          {sales && sales.series.some((row) => row.revenueTnd > 0) ? (
            <TrendChart
              points={sales.series.map((row) => ({
                label: formatBucket(row.bucket, granularity, locale),
                value: row.revenueTnd,
              }))}
              formatValue={(value) => formatMoney(value, locale)}
              ariaLabel="Courbe du chiffre d'affaires"
              height={180}
            />
          ) : (
            <AEmptyState
              title="Aucune vente sur la période"
              description="Les commandes confirmées alimentent cette courbe."
            />
          )}
        </AnalyticsSection>
        <AnalyticsSection
          title="Encaissements"
          description="Règlements pointés sur la période."
          action={<ModuleLink href="/finance" label="Ouvrir Finance" />}
        >
          {finance && finance.series.some((row) => row.collectedTnd > 0) ? (
            <ColumnChart
              points={finance.series.map((row) => ({
                label: formatBucket(row.bucket, granularity, locale),
                value: row.collectedTnd,
              }))}
              formatValue={(value) => formatMoney(value, locale)}
              ariaLabel="Encaissements par période"
              height={180}
            />
          ) : (
            <AEmptyState
              title="Aucun encaissement sur la période"
              description="Les règlements pointés alimentent cette courbe."
            />
          )}
        </AnalyticsSection>
        <AnalyticsSection
          title="Sorties de stock"
          description="Quantités sorties (livraisons, ajustements) sur la période."
          action={<ModuleLink href="/inventory" label="Ouvrir Stock" />}
        >
          {inventory && inventory.series.some((row) => row.issuesQty > 0) ? (
            <ColumnChart
              points={inventory.series.map((row) => ({
                label: formatBucket(row.bucket, granularity, locale),
                value: row.issuesQty,
              }))}
              formatValue={(value) => formatQty(value, locale)}
              ariaLabel="Sorties de stock par période"
              height={180}
            />
          ) : (
            <AEmptyState
              title="Aucune sortie de stock sur la période"
              description="Les sorties de stock alimentent cette courbe."
            />
          )}
        </AnalyticsSection>
        <AnalyticsSection
          title="Livraisons"
          description="Expéditions livrées sur la période."
          action={<ModuleLink href="/delivery" label="Ouvrir Livraison" />}
        >
          {delivery && delivery.series.some((row) => row.delivered > 0) ? (
            <ColumnChart
              points={delivery.series.map((row) => ({
                label: formatBucket(row.bucket, granularity, locale),
                value: row.delivered,
              }))}
              formatValue={(value) => formatInt(value, locale)}
              ariaLabel="Livraisons réussies par période"
              height={180}
            />
          ) : (
            <AEmptyState
              title="Aucune livraison terminée sur la période"
              description="Les expéditions livrées alimentent cette courbe."
            />
          )}
        </AnalyticsSection>
      </div>

      <div className="flex flex-wrap gap-2">
        <AButton type="button" size="sm" variant="outline" onClick={() => onTab("fuel")}>
          Carburant
        </AButton>
        <AButton type="button" size="sm" variant="outline" onClick={() => onTab("sales")}>
          Ventes
        </AButton>
        <AButton type="button" size="sm" variant="outline" onClick={() => onTab("finance")}>
          Finance
        </AButton>
        <AButton type="button" size="sm" variant="outline" onClick={() => onTab("inventory")}>
          Stock
        </AButton>
        <AButton type="button" size="sm" variant="outline" onClick={() => onTab("delivery")}>
          Livraison
        </AButton>
        <AButton type="button" size="sm" variant="outline" onClick={() => onTab("procurement")}>
          Achats
        </AButton>
        <AButton type="button" size="sm" variant="outline" onClick={() => onTab("products")}>
          Produits
        </AButton>
        <span className="ml-auto self-center text-[11px] text-a-fg-subtle">
          {fuel
            ? `${formatInt(fuel.kpis.fills, locale)} pleins · ${formatQty(fuel.kpis.liters, locale)} L`
            : null}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Finance                                                             */
/* ------------------------------------------------------------------ */

export function FinancePanel({
  state,
  previous,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<FinanceStats>;
  previous: FinanceStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  const [tab, setTab] = useState("encaissements");
  const resolved = stateMessage(state, onRetry);
  if (resolved.kind === "loading") return <ASkeleton className="h-72 w-full" />;
  if (resolved.kind === "error") return <>{resolved.node}</>;
  const data = resolved.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Finance inactif"
        description="Activez Finance pour suivre l'encours, les encaissements et les débiteurs."
      />
    );
  }
  const exportCsv = () => {
    const rows: Array<Array<string | number | null>> = [
      ["Section", "Libellé", "Montant TND", "Détail"],
      ...data.aging.map((row) => [
        "Encours",
        AGING_LABELS[row.key] ?? row.key,
        row.amountTnd,
        `${row.count} pièces`,
      ]),
      ...data.series.map((row) => [
        "Encaissements",
        row.bucket,
        row.collectedTnd,
        `${row.payments} règlements`,
      ]),
      ...data.byMethod.map((row) => [
        "Mode",
        PAYMENT_METHOD_LABELS[row.method] ?? row.method,
        row.amountTnd,
        `${row.count} règlements`,
      ]),
      ...data.topDebtors.map((row) => [
        "Débiteur",
        row.name ?? row.code ?? row.customerId,
        row.outstandingTnd,
        `${row.overdueTnd} en retard`,
      ]),
    ];
    downloadCsv(
      `statistiques-finance-${data.range.from}-${data.range.to}.csv`,
      rows,
    );
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Encaissé"
          value={formatMoney(data.kpis.collectedTnd, locale)}
          delta={
            previous
              ? deltaLabel(data.kpis.collectedTnd, previous.kpis.collectedTnd, locale)
              : `${formatInt(data.kpis.paymentCount, locale)} règlements`
          }
          deltaTone={
            previous
              ? deltaTone(data.kpis.collectedTnd, previous.kpis.collectedTnd)
              : "neutral"
          }
        />
        <AKpiCard
          label="Encours clients"
          value={formatMoney(data.kpis.outstandingTnd, locale)}
          delta={`${formatInt(data.kpis.openCount, locale)} pièces ouvertes`}
        />
        <AKpiCard
          label="En retard"
          value={formatMoney(data.kpis.overdueTnd, locale)}
          delta={`${formatInt(data.kpis.overdueCount, locale)} pièces`}
          deltaTone={data.kpis.overdueCount > 0 ? "warning" : "success"}
        />
        <AKpiCard
          label="Taux d'affectation"
          value={formatPct(data.kpis.allocationRate, locale)}
          delta={`${formatMoney(data.kpis.allocatedTnd, locale)} affectés`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ATabs
          items={FINANCE_TABS}
          value={tab}
          onValueChange={setTab}
          ariaLabel="Sections finance"
        />
        <div className="ml-auto">
          <ExportButton onClick={exportCsv} />
        </div>
      </div>

      {tab === "encaissements" ? (
        <AnalyticsSection
          title="Encaissements"
          description="Règlements pointés (POSTED) sur la période, par mode."
          action={<ModuleLink href="/finance" label="Ouvrir Finance" />}
        >
          {data.kpis.paymentCount > 0 ? (
            <ColumnChart
              points={data.series.map((row) => ({
                label: formatBucket(row.bucket, granularity, locale),
                value: row.collectedTnd,
              }))}
              formatValue={(value) => formatMoney(value, locale)}
              ariaLabel="Encaissements par période"
              height={200}
            />
          ) : (
            <AEmptyState
              title="Aucun encaissement sur la période"
              description="Pointez un règlement dans Finance pour alimenter cette vue."
            />
          )}
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-[length:var(--a-text-sm)] font-medium text-a-fg">
                Par mode de règlement
              </h3>
              <DonutChart
                ariaLabel="Répartition des encaissements par mode"
                items={data.byMethod.map((row) => ({
                  label: PAYMENT_METHOD_LABELS[row.method] ?? row.method,
                  value: row.amountTnd,
                }))}
                formatValue={(value) => formatMoney(value, locale)}
                centerLabel="Modes"
                emptyLabel="Aucun encaissement sur la période."
              />
            </div>
            <div className="flex flex-col items-center justify-center gap-2">
              <GaugeChart
                value={data.kpis.allocationRate}
                label="Affecté / encaissé"
                ariaLabel="Taux d'affectation des encaissements"
                formatValue={(value) => formatPct(value, locale)}
              />
              <p className="text-center text-[11px] text-a-fg-muted">
                {formatMoney(data.kpis.allocatedTnd, locale)} affectés sur{" "}
                {formatMoney(data.kpis.collectedTnd, locale)} encaissés
              </p>
            </div>
          </div>
        </AnalyticsSection>
      ) : null}

      {tab === "encours" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <AnalyticsSection
            title="Balance âgée"
            description="Encours clients par ancienneté d'échéance, à date."
          >
            <BarList
              ariaLabel="Encours clients par tranche d'échéance"
              items={data.aging.map((row) => ({
                label: AGING_LABELS[row.key] ?? row.key,
                value: row.amountTnd,
                hint: `${formatInt(row.count, locale)} pièces`,
              }))}
              formatValue={(value) => formatMoney(value, locale)}
              emptyLabel="Aucun encours client."
            />
          </AnalyticsSection>
          <AnalyticsSection
            title="Échéances proches"
            description="Encours arrivant à échéance sous 7 jours."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <AKpiCard
                label="Échéances 7 jours"
                value={formatMoney(data.kpis.dueSoonTnd, locale)}
              />
              <AKpiCard
                label="Pièces ouvertes"
                value={formatInt(data.kpis.openCount, locale)}
              />
              <AKpiCard
                label="Total encours"
                value={formatMoney(data.kpis.outstandingTnd, locale)}
              />
              <AKpiCard
                label="Dont en retard"
                value={formatMoney(data.kpis.overdueTnd, locale)}
                deltaTone={data.kpis.overdueCount > 0 ? "warning" : "success"}
              />
            </div>
          </AnalyticsSection>
        </div>
      ) : null}

      {tab === "debiteurs" ? (
        <AnalyticsSection
          title="Principaux débiteurs"
          description="Clients portant le plus gros encours ouvert."
        >
          <BarList
            ariaLabel="Encours par client"
            items={data.topDebtors.map((row) => ({
              label: row.name ?? row.code ?? "Client",
              value: row.outstandingTnd,
              hint: `${formatMoney(row.overdueTnd, locale)} en retard · ${formatInt(row.openCount, locale)} pièces`,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            emptyLabel="Aucun débiteur ouvert."
          />
          {data.topDebtors.length > 0 ? (
            <ASoftTable className="mt-4">
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>Code</ASoftTh>
                  <ASoftTh>Client</ASoftTh>
                  <ASoftTh>Encours</ASoftTh>
                  <ASoftTh>En retard</ASoftTh>
                  <ASoftTh>Pièces</ASoftTh>
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {data.topDebtors.map((row) => (
                  <ASoftTr key={row.customerId}>
                    <ASoftTd className="a-mono text-[length:var(--a-text-xs)]">
                      {row.code ?? "—"}
                    </ASoftTd>
                    <ASoftTd>{row.name ?? "—"}</ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {formatMoney(row.outstandingTnd, locale)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {formatMoney(row.overdueTnd, locale)}
                    </ASoftTd>
                    <ASoftTd className="a-tabular">{row.openCount}</ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          ) : null}
        </AnalyticsSection>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stock                                                               */
/* ------------------------------------------------------------------ */

export function InventoryPanel({
  state,
  previous,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<InventoryStats>;
  previous: InventoryStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  const [tab, setTab] = useState("rotation");
  const resolved = stateMessage(state, onRetry);
  if (resolved.kind === "loading") return <ASkeleton className="h-72 w-full" />;
  if (resolved.kind === "error") return <>{resolved.node}</>;
  const data = resolved.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Stock inactif"
        description="Activez Stock pour suivre la rotation, la couverture et les DLC."
      />
    );
  }
  const exportCsv = () => {
    const rows: Array<Array<string | number | null>> = [
      ["Section", "Libellé", "Quantité", "Détail"],
      ...data.series.map((row) => [
        "Rotation",
        row.bucket,
        row.issuesQty,
        `${row.adjustNet} ajustement net`,
      ]),
      ...data.byProduct.map((row) => [
        "Produit",
        `${row.sku} · ${row.name}`,
        row.issuesQty,
        `${row.onHandQty} en stock · couverture ${row.coverageDays ?? "—"} j`,
      ]),
      ...data.dlcRisk.map((row) => [
        "DLC",
        `${row.lotCode} · ${row.sku}`,
        row.qtyOnHand,
        `DLC ${row.dlc} · ${row.daysLeft} j`,
      ]),
      ...data.dormant.map((row) => [
        "Dormant",
        `${row.sku} · ${row.name}`,
        row.onHandQty,
        row.lastMovementAt ?? "aucun mouvement",
      ]),
    ];
    downloadCsv(
      `statistiques-stock-${data.range.from}-${data.range.to}.csv`,
      rows,
    );
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Stock physique"
          value={formatQty(data.kpis.onHandQty, locale)}
          delta={`${formatInt(data.kpis.balanceLines, locale)} lignes`}
        />
        <AKpiCard
          label="Disponible"
          value={formatQty(data.kpis.availableQty, locale)}
          delta={`${formatQty(data.kpis.reservedQty, locale)} réservés`}
        />
        <AKpiCard
          label="Sorties"
          value={formatQty(data.kpis.issuesQty, locale)}
          delta={
            previous
              ? deltaLabel(data.kpis.issuesQty, previous.kpis.issuesQty, locale)
              : undefined
          }
          deltaTone={
            previous
              ? deltaTone(data.kpis.issuesQty, previous.kpis.issuesQty)
              : "neutral"
          }
        />
        <AKpiCard
          label="Couverture"
          value={formatDays(data.kpis.coverageDays, locale)}
          delta={`${formatInt(data.kpis.openLots, locale)} lots ouverts`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ATabs
          items={INVENTORY_TABS}
          value={tab}
          onValueChange={setTab}
          ariaLabel="Sections stock"
        />
        <div className="ml-auto">
          <ExportButton onClick={exportCsv} />
        </div>
      </div>

      {tab === "rotation" ? (
        <div className="space-y-4">
          <AnalyticsSection
            title="Rotation du stock"
            description="Quantités sorties sur la période — livraisons et ajustements d'issue."
            action={<ModuleLink href="/inventory" label="Ouvrir Stock" />}
          >
            {data.kpis.issuesQty > 0 ? (
              <ColumnChart
                points={data.series.map((row) => ({
                  label: formatBucket(row.bucket, granularity, locale),
                  value: row.issuesQty,
                }))}
                formatValue={(value) => formatQty(value, locale)}
                ariaLabel="Sorties de stock par période"
                height={200}
              />
            ) : (
              <AEmptyState
                title="Aucune sortie de stock sur la période"
                description="Les sorties de stock alimentent cette vue."
              />
            )}
          </AnalyticsSection>
          <AnalyticsSection
            title="Produits les plus mouvementés"
            description="Quantités sorties et couverture de stock sur la période."
          >
            <BarList
              ariaLabel="Sorties de stock par produit"
              items={data.byProduct.map((row) => ({
                label: row.name,
                value: row.issuesQty,
                hint: `${formatQty(row.onHandQty, locale)} en stock · ${formatDays(row.coverageDays, locale)}`,
              }))}
              formatValue={(value) => formatQty(value, locale)}
              emptyLabel="Aucun produit sorti sur la période."
            />
          </AnalyticsSection>
        </div>
      ) : null}

      {tab === "dlc" ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <AKpiCard
              label="DLC sous 7 jours"
              value={formatQty(data.kpis.dlc7Qty, locale)}
              deltaTone={data.kpis.dlc7Qty > 0 ? "warning" : "success"}
            />
            <AKpiCard
              label="DLC sous 30 jours"
              value={formatQty(data.kpis.dlc30Qty, locale)}
            />
            <AKpiCard
              label="Lots ouverts"
              value={formatInt(data.kpis.openLots, locale)}
            />
            <AKpiCard
              label="Produits dormants"
              value={formatInt(data.kpis.dormantCount, locale)}
              deltaTone={data.kpis.dormantCount > 0 ? "warning" : "success"}
            />
          </div>
          <AnalyticsSection
            title="Lots proches de la DLC"
            description="Lots ouverts dont la date limite est dans 30 jours (ou dépassée)."
          >
            {data.dlcRisk.length === 0 ? (
              <AEmptyState
                title="Aucun lot proche de la DLC"
                description="Aucun lot ouvert ne périme dans les 30 prochains jours."
              />
            ) : (
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Lot</ASoftTh>
                    <ASoftTh>Produit</ASoftTh>
                    <ASoftTh>DLC</ASoftTh>
                    <ASoftTh>Jours</ASoftTh>
                    <ASoftTh>Quantité</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {data.dlcRisk.map((row) => (
                    <ASoftTr key={row.lotId}>
                      <ASoftTd className="a-mono text-[length:var(--a-text-xs)]">
                        {row.lotCode}
                      </ASoftTd>
                      <ASoftTd>
                        {row.sku} · {row.name}
                      </ASoftTd>
                      <ASoftTd className="a-mono a-tabular">
                        {formatDate(row.dlc, locale)}
                      </ASoftTd>
                      <ASoftTd
                        className={
                          row.daysLeft <= 7
                            ? "a-tabular text-a-warning"
                            : "a-tabular"
                        }
                      >
                        {row.daysLeft}
                      </ASoftTd>
                      <ASoftTd className="a-mono a-tabular">
                        {formatQty(row.qtyOnHand, locale)}
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
          </AnalyticsSection>
        </div>
      ) : null}

      {tab === "entrepots" ? (
        <div className="space-y-4">
          <AnalyticsSection
            title="Stock par entrepôt"
            description="Quantités physiques et disponibles par entrepôt."
          >
            <BarList
              ariaLabel="Stock physique par entrepôt"
              items={data.byWarehouse.map((row) => ({
                label: row.name,
                value: row.onHandQty,
                hint: `${formatQty(row.availableQty, locale)} disponibles · ${formatInt(row.lots, locale)} lots`,
              }))}
              formatValue={(value) => formatQty(value, locale)}
              emptyLabel="Aucun stock enregistré."
            />
          </AnalyticsSection>
          <AnalyticsSection
            title="Produits dormants"
            description="Stock positif sans aucun mouvement depuis 90 jours."
          >
            {data.dormant.length === 0 ? (
              <AEmptyState
                title="Aucun produit dormant"
                description="Tout le stock positif a bougé dans les 90 derniers jours."
              />
            ) : (
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>SKU</ASoftTh>
                    <ASoftTh>Produit</ASoftTh>
                    <ASoftTh>Stock</ASoftTh>
                    <ASoftTh>Dernier mouvement</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {data.dormant.map((row) => (
                    <ASoftTr key={row.productId}>
                      <ASoftTd className="a-mono text-[length:var(--a-text-xs)]">
                        {row.sku}
                      </ASoftTd>
                      <ASoftTd>{row.name}</ASoftTd>
                      <ASoftTd className="a-mono a-tabular">
                        {formatQty(row.onHandQty, locale)}
                      </ASoftTd>
                      <ASoftTd className="a-tabular">
                        {row.lastMovementAt
                          ? formatDate(row.lastMovementAt, locale)
                          : "Aucun mouvement"}
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
          </AnalyticsSection>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Livraison                                                           */
/* ------------------------------------------------------------------ */

export function DeliveryPanel({
  state,
  previous,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<DeliveryStats>;
  previous: DeliveryStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  const [tab, setTab] = useState("volumes");
  const resolved = stateMessage(state, onRetry);
  if (resolved.kind === "loading") return <ASkeleton className="h-72 w-full" />;
  if (resolved.kind === "error") return <>{resolved.node}</>;
  const data = resolved.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Livraison inactif"
        description="Activez Livraison pour suivre les tournées, les délais et la ponctualité."
      />
    );
  }
  const exportCsv = () => {
    const rows: Array<Array<string | number | null>> = [
      ["Section", "Libellé", "Valeur", "Détail"],
      ...data.series.map((row) => [
        "Volume",
        row.bucket,
        row.delivered,
        `${row.created} créées · ${row.failed} échecs`,
      ]),
      ...data.byStatus.map((row) => [
        "Statut",
        SHIPMENT_STATUS_LABELS[row.status] ?? row.status,
        row.count,
        "",
      ]),
      ...data.byDriver.map((row) => [
        "Livreur",
        row.driverLabel ?? "Non affecté",
        row.delivered,
        `${row.failed} échecs · ${row.avgDeliveryHours ?? "—"} h`,
      ]),
      ...data.heatmap.map((row) => [
        "Créneau",
        `${WEEKDAY_LABELS[row.weekday - 1] ?? row.weekday} ${row.hour}:00`,
        row.count,
        "",
      ]),
    ];
    downloadCsv(
      `statistiques-livraison-${data.range.from}-${data.range.to}.csv`,
      rows,
    );
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Expéditions"
          value={formatInt(data.kpis.shipments, locale)}
          delta={`${formatInt(data.kpis.inProgress, locale)} en cours`}
        />
        <AKpiCard
          label="Livrées"
          value={formatInt(data.kpis.delivered, locale)}
          delta={
            previous
              ? deltaLabel(data.kpis.delivered, previous.kpis.delivered, locale)
              : undefined
          }
          deltaTone={
            previous
              ? deltaTone(data.kpis.delivered, previous.kpis.delivered)
              : "neutral"
          }
        />
        <AKpiCard
          label="Échecs"
          value={formatInt(data.kpis.failed, locale)}
          deltaTone={data.kpis.failed > 0 ? "warning" : "success"}
        />
        <AKpiCard
          label="Ponctualité"
          value={formatPct(data.kpis.onTimeRate, locale)}
          delta={`${formatHours(data.kpis.avgDeliveryHours, locale)} de trajet`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ATabs
          items={DELIVERY_TABS}
          value={tab}
          onValueChange={setTab}
          ariaLabel="Sections livraison"
        />
        <div className="ml-auto">
          <ExportButton onClick={exportCsv} />
        </div>
      </div>

      {tab === "volumes" ? (
        <div className="space-y-4">
          <AnalyticsSection
            title="Livraisons terminées"
            description="Expéditions livrées par période."
            action={<ModuleLink href="/delivery" label="Ouvrir Livraison" />}
          >
            {data.kpis.delivered > 0 ? (
              <ColumnChart
                points={data.series.map((row) => ({
                  label: formatBucket(row.bucket, granularity, locale),
                  value: row.delivered,
                }))}
                formatValue={(value) => formatInt(value, locale)}
                ariaLabel="Livraisons réussies par période"
                height={200}
              />
            ) : (
              <AEmptyState
                title="Aucune livraison terminée sur la période"
                description="Les expéditions livrées alimentent cette vue."
              />
            )}
          </AnalyticsSection>
          <AnalyticsSection
            title="Répartition par statut"
            description="État actuel des expéditions créées sur la période."
          >
            <DonutChart
              ariaLabel="Répartition des expéditions par statut"
              items={data.byStatus.map((row) => ({
                label: SHIPMENT_STATUS_LABELS[row.status] ?? row.status,
                value: row.count,
              }))}
              formatValue={(value) => formatInt(value, locale)}
              centerLabel="Statuts"
              emptyLabel="Aucune expédition sur la période."
            />
          </AnalyticsSection>
        </div>
      ) : null}

      {tab === "delais" ? (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <AnalyticsSection
              title="Ponctualité"
              description="Livraisons terminées au plus tard le jour de la tournée."
            >
              <div className="flex flex-col items-center gap-2">
                <GaugeChart
                  value={data.kpis.onTimeRate}
                  label="Livrées à temps"
                  ariaLabel="Taux de livraisons à temps"
                  formatValue={(value) => formatPct(value, locale)}
                />
                <p className="text-center text-[11px] text-a-fg-muted">
                  {formatInt(data.kpis.delivered, locale)} livrées ·{" "}
                  {formatInt(data.kpis.failed, locale)} échecs
                </p>
              </div>
            </AnalyticsSection>
            <AnalyticsSection
              title="Délais moyens"
              description="Préparation et trajet mesurés sur les horodatages réels."
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <AKpiCard
                  label="Préparation"
                  value={formatHours(data.kpis.avgPrepHours, locale)}
                  delta="création → affectation"
                />
                <AKpiCard
                  label="Trajet"
                  value={formatHours(data.kpis.avgDeliveryHours, locale)}
                  delta="départ → livraison"
                />
                <AKpiCard
                  label="Montant livré"
                  value={formatMoney(data.kpis.amountDeliveredTnd, locale)}
                />
                <AKpiCard
                  label="En cours"
                  value={formatInt(data.kpis.inProgress, locale)}
                />
              </div>
            </AnalyticsSection>
          </div>
          <AnalyticsSection
            title="Par livreur"
            description="Livraisons réussies et délai moyen de trajet."
          >
            <BarList
              ariaLabel="Livraisons par livreur"
              items={data.byDriver.map((row) => ({
                label: row.driverLabel ?? "Non affecté",
                value: row.delivered,
                hint: `${formatInt(row.failed, locale)} échecs · ${formatHours(row.avgDeliveryHours, locale)}`,
              }))}
              formatValue={(value) => formatInt(value, locale)}
              emptyLabel="Aucun livreur sur la période."
            />
          </AnalyticsSection>
        </div>
      ) : null}

      {tab === "heatmap" ? (
        <AnalyticsSection
          title="Créneaux de livraison"
          description="Nombre de livraisons terminées par jour de la semaine et heure UTC."
        >
          {data.heatmap.length === 0 ? (
            <AEmptyState
              title="Aucune livraison terminée"
              description="Les livraisons terminées alimentent cette carte."
            />
          ) : (
            <HeatmapChart
              cells={data.heatmap}
              weekdayLabels={WEEKDAY_LABELS}
              ariaLabel="Carte des livraisons par jour et heure"
            />
          )}
        </AnalyticsSection>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Achats                                                              */
/* ------------------------------------------------------------------ */

export function ProcurementPanel({
  state,
  previous,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<ProcurementStats>;
  previous: ProcurementStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  const [tab, setTab] = useState("montants");
  const resolved = stateMessage(state, onRetry);
  if (resolved.kind === "loading") return <ASkeleton className="h-72 w-full" />;
  if (resolved.kind === "error") return <>{resolved.node}</>;
  const data = resolved.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Achats inactif"
        description="Activez Achats pour suivre les commandes, les fournisseurs et les délais."
      />
    );
  }
  const exportCsv = () => {
    const rows: Array<Array<string | number | null>> = [
      ["Section", "Libellé", "Montant TND", "Détail"],
      ...data.series.map((row) => [
        "Commandes",
        row.bucket,
        row.orderedTnd,
        `${row.poCount} commandes`,
      ]),
      ...data.byStatus.map((row) => [
        "Statut",
        PO_STATUS_LABELS[row.status] ?? row.status,
        row.amountTnd,
        `${row.count} commandes`,
      ]),
      ...data.topSuppliers.map((row) => [
        "Fournisseur",
        `${row.code} · ${row.name}`,
        row.orderedTnd,
        `${row.poCount} commandes · ${row.lateCount} en retard · ${row.avgLeadDays ?? "—"} j`,
      ]),
      ...data.topFamilies.map((row) => [
        "Famille",
        row.typeLabel ?? row.typeKey,
        row.orderedTnd,
        `${row.qty} unités`,
      ]),
      ...data.lateOrders.map((row) => [
        "Retard",
        `${row.number} · ${row.supplierName}`,
        row.amountTnd,
        `échéance ${row.expectedDate} · ${row.daysLate} j`,
      ]),
    ];
    downloadCsv(
      `statistiques-achats-${data.range.from}-${data.range.to}.csv`,
      rows,
    );
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Montant commandé"
          value={formatMoney(data.kpis.orderedTnd, locale)}
          delta={
            previous
              ? deltaLabel(data.kpis.orderedTnd, previous.kpis.orderedTnd, locale)
              : `${formatInt(data.kpis.poCount, locale)} commandes`
          }
          deltaTone={
            previous
              ? deltaTone(data.kpis.orderedTnd, previous.kpis.orderedTnd)
              : "neutral"
          }
        />
        <AKpiCard
          label="Montant reçu"
          value={formatMoney(data.kpis.receivedTnd, locale)}
          delta={`${formatInt(data.kpis.openCount, locale)} commandes ouvertes`}
        />
        <AKpiCard
          label="Commandes en retard"
          value={formatInt(data.kpis.lateCount, locale)}
          deltaTone={data.kpis.lateCount > 0 ? "warning" : "success"}
        />
        <AKpiCard
          label="Délai moyen"
          value={formatDays(data.kpis.avgLeadDays, locale)}
          delta="confirmation → réception"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ATabs
          items={PROCUREMENT_TABS}
          value={tab}
          onValueChange={setTab}
          ariaLabel="Sections achats"
        />
        <div className="ml-auto">
          <ExportButton onClick={exportCsv} />
        </div>
      </div>

      {tab === "montants" ? (
        <div className="space-y-4">
          <AnalyticsSection
            title="Commandes fournisseurs"
            description="Montants commandés sur la période (lignes réelles)."
            action={<ModuleLink href="/procurement" label="Ouvrir Achats" />}
          >
            {data.kpis.poCount > 0 ? (
              <ColumnChart
                points={data.series.map((row) => ({
                  label: formatBucket(row.bucket, granularity, locale),
                  value: row.orderedTnd,
                }))}
                formatValue={(value) => formatMoney(value, locale)}
                ariaLabel="Montants commandés par période"
                height={200}
              />
            ) : (
              <AEmptyState
                title="Aucune commande sur la période"
                description="Les commandes fournisseurs alimentent cette vue."
              />
            )}
          </AnalyticsSection>
          <AnalyticsSection
            title="Répartition par statut"
            description="État actuel des commandes créées sur la période."
          >
            <DonutChart
              ariaLabel="Répartition des commandes par statut"
              items={data.byStatus.map((row) => ({
                label: PO_STATUS_LABELS[row.status] ?? row.status,
                value: row.amountTnd,
              }))}
              formatValue={(value) => formatMoney(value, locale)}
              centerLabel="Statuts"
              emptyLabel="Aucune commande sur la période."
            />
          </AnalyticsSection>
        </div>
      ) : null}

      {tab === "fournisseurs" ? (
        <div className="space-y-4">
          <AnalyticsSection
            title="Principaux fournisseurs"
            description="Montants commandés et retards constatés."
          >
            <BarList
              ariaLabel="Montants commandés par fournisseur"
              items={data.topSuppliers.map((row) => ({
                label: row.name,
                value: row.orderedTnd,
                hint: `${formatInt(row.poCount, locale)} commandes · ${formatInt(row.lateCount, locale)} en retard · ${formatDays(row.avgLeadDays, locale)}`,
              }))}
              formatValue={(value) => formatMoney(value, locale)}
              emptyLabel="Aucun fournisseur sur la période."
            />
          </AnalyticsSection>
          <AnalyticsSection
            title="Commandes en retard"
            description="Échéance dépassée et commande non reçue ni annulée."
          >
            {data.lateOrders.length === 0 ? (
              <AEmptyState
                title="Aucune commande en retard"
                description="Toutes les commandes ouvertes sont dans les délais."
              />
            ) : (
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Commande</ASoftTh>
                    <ASoftTh>Fournisseur</ASoftTh>
                    <ASoftTh>Échéance</ASoftTh>
                    <ASoftTh>Retard</ASoftTh>
                    <ASoftTh>Montant</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {data.lateOrders.map((row) => (
                    <ASoftTr key={row.poId}>
                      <ASoftTd className="a-mono text-[length:var(--a-text-xs)]">
                        {row.number}
                      </ASoftTd>
                      <ASoftTd>{row.supplierName}</ASoftTd>
                      <ASoftTd className="a-mono a-tabular">
                        {formatDate(row.expectedDate, locale)}
                      </ASoftTd>
                      <ASoftTd className="a-tabular text-a-warning">
                        {formatDays(row.daysLate, locale)}
                      </ASoftTd>
                      <ASoftTd className="a-mono a-tabular">
                        {formatMoney(row.amountTnd, locale)}
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
          </AnalyticsSection>
        </div>
      ) : null}

      {tab === "familles" ? (
        <AnalyticsSection
          title="Achats par famille"
          description="Montants commandés par famille produit (type produit)."
        >
          <BarList
            ariaLabel="Montants commandés par famille produit"
            items={data.topFamilies.map((row) => ({
              label: row.typeLabel ?? row.typeKey ?? "Sans famille",
              value: row.orderedTnd,
              hint: `${formatQty(row.qty, locale)} unités`,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            emptyLabel="Aucune commande sur la période."
          />
        </AnalyticsSection>
      ) : null}
    </div>
  );
}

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
import {
  CircularKpiRow,
  ComparativeKpiGrid,
  PanelEnrichment,
  RadarCard,
} from "@/components/analytics/insight-enrichment";
import { analyzeSeries, zoneToneAt } from "@/lib/analytics-insight";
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
  const pctOf = (value: number, base: number): number | null =>
    base > 0 ? (value / base) * 100 : null;
  const salesPoints = (sales?.series ?? []).map((row) => ({
    bucket: row.bucket,
    value: row.revenueTnd,
  }));
  const salesAnalysis = sales ? analyzeSeries(salesPoints) : null;
  const overdueShare = finance
    ? pctOf(finance.kpis.overdueTnd, finance.kpis.outstandingTnd)
    : null;
  const dlcShare = inventory
    ? pctOf(inventory.kpis.dlc7Qty, inventory.kpis.onHandQty)
    : null;
  const receptionRate = procurement
    ? pctOf(procurement.kpis.receivedTnd, procurement.kpis.orderedTnd)
    : null;
  const overviewReport: string[] = [];
  if (sales) {
    overviewReport.push(
      `Ventes : ${formatMoney(sales.kpis.revenueTnd, locale)} HT confirmés sur ${formatInt(sales.kpis.orders, locale)} commande(s), panier moyen ${formatMoney(sales.kpis.avgBasketTnd, locale)}.`,
    );
  }
  if (finance) {
    overviewReport.push(
      `Finance : ${formatMoney(finance.kpis.collectedTnd, locale)} encaissés, ${formatMoney(finance.kpis.outstandingTnd, locale)} d'encours dont ${formatMoney(finance.kpis.overdueTnd, locale)} en retard (${formatPct(overdueShare, locale)}).`,
    );
  }
  if (inventory) {
    overviewReport.push(
      `Stock : ${formatQty(inventory.kpis.issuesQty, locale)} sortis, couverture ${formatDays(inventory.kpis.coverageDays, locale)}, ${formatQty(inventory.kpis.dlc7Qty, locale)} unité(s) à DLC < 7 jours.`,
    );
  }
  if (delivery) {
    overviewReport.push(
      `Livraison : ${formatInt(delivery.kpis.delivered, locale)} livrée(s) sur ${formatInt(delivery.kpis.shipments, locale)} expédition(s), ponctualité ${formatPct(delivery.kpis.onTimeRate, locale)}.`,
    );
  }
  if (procurement) {
    overviewReport.push(
      `Achats : ${formatMoney(procurement.kpis.orderedTnd, locale)} commandés, ${formatMoney(procurement.kpis.receivedTnd, locale)} reçus, ${formatInt(procurement.kpis.lateCount, locale)} commande(s) en retard.`,
    );
  }
  if (fuel) {
    overviewReport.push(
      `Carburant : ${formatQty(fuel.kpis.liters, locale)} L sur ${formatInt(fuel.kpis.fills, locale)} plein(s)${
        fuel.kpis.consumptionL100 != null
          ? `, consommation moyenne ${fuel.kpis.consumptionL100} L/100 km`
          : ""
      }.`,
    );
  }
  if (overviewReport.length === 0 && !loading) {
    overviewReport.push(
      "Aucune donnée disponible sur la période — vérifiez les modules actifs et les filtres.",
    );
  }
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

      <AnalyticsSection
        title="Rapport express — vue d'ensemble"
        description="Synthèse déterministe des modules instrumentés sur la période sélectionnée."
      >
        <ul className="space-y-1.5">
          {overviewReport.map((line, index) => (
            <li
              key={index}
              className="flex gap-2 text-[length:var(--a-text-xs)] leading-relaxed text-a-fg"
            >
              <span
                aria-hidden
                className="mt-[6px] size-1.5 shrink-0 rounded-full bg-a-accent"
              />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </AnalyticsSection>

      <div className="grid gap-4 lg:grid-cols-2">
        <RadarCard
          title="Radar multi-modules"
          description="Profil transversal de la période : ventes, finance, achats, stock, livraison et carburant (une échelle par axe)."
          axes={[
            { label: "CA HT" },
            { label: "Encaissé" },
            { label: "Achats engagés" },
            { label: "Sorties stock" },
            { label: "Livrées" },
            { label: "Carburant (L)" },
          ]}
          series={[
            {
              id: "overview",
              label: "Période sélectionnée",
              tone: "accent",
              values: [
                sales?.kpis.revenueTnd ?? 0,
                finance?.kpis.collectedTnd ?? 0,
                procurement?.kpis.orderedTnd ?? 0,
                inventory?.kpis.issuesQty ?? 0,
                delivery?.kpis.delivered ?? 0,
                fuel?.kpis.liters ?? 0,
              ],
            },
          ]}
          ariaLabel="Profil transversal des modules sur la période"
        />
        <CircularKpiRow
          title="Taux clés multi-modules"
          description="Indicateurs de santé transversaux issus des agrégats réels."
          items={[
            {
              label: "Ponctualité livraison",
              display: formatPct(delivery?.kpis.onTimeRate ?? null, locale),
              value: delivery?.kpis.onTimeRate ?? null,
              hint: "livrées à temps",
              tone:
                delivery?.kpis.onTimeRate == null
                  ? "accent"
                  : delivery.kpis.onTimeRate >= 90
                    ? "success"
                    : delivery.kpis.onTimeRate >= 70
                      ? "warning"
                      : "danger",
              ariaLabel: "Taux de livraisons à temps",
            },
            {
              label: "Affectation finance",
              display: formatPct(finance?.kpis.allocationRate ?? null, locale),
              value: finance?.kpis.allocationRate ?? null,
              hint: "encaissements affectés",
              tone:
                finance?.kpis.allocationRate == null
                  ? "accent"
                  : finance.kpis.allocationRate >= 80
                    ? "success"
                    : "warning",
              ariaLabel: "Taux d'affectation des encaissements",
            },
            {
              label: "Encours échu",
              display: formatPct(overdueShare, locale),
              value: overdueShare,
              hint: "part de l'encours",
              tone:
                overdueShare == null
                  ? "accent"
                  : overdueShare <= 10
                    ? "success"
                    : overdueShare <= 30
                      ? "warning"
                      : "danger",
              ariaLabel: "Part des encours échus dans l'encours client",
            },
            {
              label: "Réception achats",
              display: formatPct(receptionRate, locale),
              value: receptionRate,
              hint: "reçu / commandé",
              tone:
                receptionRate == null
                  ? "accent"
                  : receptionRate >= 80
                    ? "success"
                    : "warning",
              ariaLabel: "Part des achats déjà réceptionnés",
            },
            {
              label: "DLC < 7 jours",
              display: formatPct(dlcShare, locale),
              value: dlcShare,
              hint: "part du stock",
              tone:
                dlcShare == null
                  ? "accent"
                  : dlcShare <= 2
                    ? "success"
                    : "warning",
              ariaLabel: "Part du stock dont la DLC est sous 7 jours",
            },
          ]}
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
              zones={salesAnalysis?.zones}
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
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.collectedTnd,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const overdueShare =
    data.kpis.outstandingTnd > 0
      ? (data.kpis.overdueTnd / data.kpis.outstandingTnd) * 100
      : null;
  const dueSoonShare =
    data.kpis.outstandingTnd > 0
      ? (data.kpis.dueSoonTnd / data.kpis.outstandingTnd) * 100
      : null;
  const topMethod = [...data.byMethod].sort(
    (a, b) => b.amountTnd - a.amountTnd,
  )[0];
  const topMethodShare =
    topMethod && data.kpis.collectedTnd > 0
      ? (topMethod.amountTnd / data.kpis.collectedTnd) * 100
      : null;
  const topDebtor = data.topDebtors[0];
  const topDebtorShare =
    topDebtor && data.kpis.outstandingTnd > 0
      ? (topDebtor.outstandingTnd / data.kpis.outstandingTnd) * 100
      : null;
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

      <PanelEnrichment
        subject="les encaissements"
        points={seriesPoints}
        format={(value) => formatMoney(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        previousTotal={previous?.kpis.collectedTnd ?? null}
        stats={[
          {
            label: "Taux d'affectation",
            value: formatPct(data.kpis.allocationRate, locale),
            hint: `${formatMoney(data.kpis.allocatedTnd, locale)} affectés`,
          },
          {
            label: "Poids du retard",
            value: formatPct(overdueShare, locale),
            hint: "encours échu / encours",
            tone: data.kpis.overdueCount > 0 ? "warning" : "success",
          },
        ]}
        alerts={[
          data.kpis.overdueCount > 0
            ? `${formatInt(data.kpis.overdueCount, locale)} pièce(s) en retard pour ${formatMoney(data.kpis.overdueTnd, locale)}.`
            : null,
        ]}
      />

      {previous ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <ComparativeKpiGrid
            title="Finance — actuel vs précédent"
            items={[
              {
                label: "Encaissé",
                current: data.kpis.collectedTnd,
                reference: previous.kpis.collectedTnd,
                format: (value) => formatMoney(value, locale),
              },
              {
                label: "Encours clients",
                current: data.kpis.outstandingTnd,
                reference: previous.kpis.outstandingTnd,
                format: (value) => formatMoney(value, locale),
                invert: true,
              },
              {
                label: "En retard",
                current: data.kpis.overdueTnd,
                reference: previous.kpis.overdueTnd,
                format: (value) => formatMoney(value, locale),
                invert: true,
              },
              {
                label: "Échéances 7 jours",
                current: data.kpis.dueSoonTnd,
                reference: previous.kpis.dueSoonTnd,
                format: (value) => formatMoney(value, locale),
                invert: true,
              },
              {
                label: "Taux d'affectation",
                current: data.kpis.allocationRate ?? 0,
                reference: previous.kpis.allocationRate ?? 0,
                format: (value) => formatPct(value, locale),
              },
              {
                label: "Règlements",
                current: data.kpis.paymentCount,
                reference: previous.kpis.paymentCount,
                format: (value) => formatInt(value, locale),
              },
            ]}
          />
          <RadarCard
            title="Radar finance"
            description="Profil période actuelle / période précédente (une échelle par axe)."
            axes={[
              { label: "Encaissé" },
              { label: "Encours" },
              { label: "En retard" },
              { label: "Échéances 7j" },
              { label: "Affecté" },
              { label: "Règlements" },
            ]}
            series={[
              {
                id: "current",
                label: "Période actuelle",
                tone: "accent",
                values: [
                  data.kpis.collectedTnd,
                  data.kpis.outstandingTnd,
                  data.kpis.overdueTnd,
                  data.kpis.dueSoonTnd,
                  data.kpis.allocatedTnd,
                  data.kpis.paymentCount,
                ],
              },
              {
                id: "previous",
                label: "Période précédente",
                tone: "warning",
                values: [
                  previous.kpis.collectedTnd,
                  previous.kpis.outstandingTnd,
                  previous.kpis.overdueTnd,
                  previous.kpis.dueSoonTnd,
                  previous.kpis.allocatedTnd,
                  previous.kpis.paymentCount,
                ],
              },
            ]}
            ariaLabel="Profil finance : période actuelle comparée à la période précédente"
          />
        </div>
      ) : null}

      <CircularKpiRow
        title="Finance — ratios clés"
        description="Affectation des encaissements, poids du retard et concentration."
        items={[
          {
            label: "Taux d'affectation",
            display: formatPct(data.kpis.allocationRate, locale),
            value: data.kpis.allocationRate,
            hint: "encaissé affecté",
            tone:
              data.kpis.allocationRate == null
                ? "accent"
                : data.kpis.allocationRate >= 80
                  ? "success"
                  : data.kpis.allocationRate >= 50
                    ? "warning"
                    : "danger",
            ariaLabel: "Taux d'affectation des encaissements",
          },
          {
            label: "Retard / encours",
            display: formatPct(overdueShare, locale),
            value: overdueShare,
            hint: `${formatInt(data.kpis.overdueCount, locale)} pièce(s)`,
            tone:
              overdueShare == null
                ? "accent"
                : overdueShare <= 10
                  ? "success"
                  : overdueShare <= 30
                    ? "warning"
                    : "danger",
            ariaLabel: "Part des encours échus dans l'encours total",
          },
          {
            label: "Échéances 7 j",
            display: formatPct(dueSoonShare, locale),
            value: dueSoonShare,
            hint: "part de l'encours",
            tone: "warning",
            ariaLabel: "Part des encours arrivant à échéance sous 7 jours",
          },
          {
            label: "Mode dominant",
            display: formatPct(topMethodShare, locale),
            value: topMethodShare,
            hint: topMethod
              ? (PAYMENT_METHOD_LABELS[topMethod.method] ?? topMethod.method)
              : "—",
            tone: "accent",
            ariaLabel: "Part du mode de règlement dominant dans les encaissements",
          },
          {
            label: "Top débiteur",
            display: formatPct(topDebtorShare, locale),
            value: topDebtorShare,
            hint: topDebtor?.name ?? topDebtor?.code ?? "—",
            tone: "danger",
            ariaLabel: "Part du premier débiteur dans l'encours client",
          },
        ]}
      />

      {tab === "encaissements" ? (
        <AnalyticsSection
          title="Encaissements"
          description="Règlements pointés (POSTED) sur la période, par mode."
          action={<ModuleLink href="/finance" label="Ouvrir Finance" />}
        >
          {data.kpis.paymentCount > 0 ? (
            <ColumnChart
              points={data.series.map((row, index) => ({
                label: formatBucket(row.bucket, granularity, locale),
                value: row.collectedTnd,
                tone: zoneToneAt(index, analysis.zones) ?? "accent",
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
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.issuesQty,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const pctOf = (value: number, base: number): number | null =>
    base > 0 ? (value / base) * 100 : null;
  const availableShare = pctOf(data.kpis.availableQty, data.kpis.onHandQty);
  const reservedShare = pctOf(data.kpis.reservedQty, data.kpis.onHandQty);
  const dlc7Share = pctOf(data.kpis.dlc7Qty, data.kpis.onHandQty);
  const dlc30Share = pctOf(data.kpis.dlc30Qty, data.kpis.onHandQty);
  const dormantShare = pctOf(data.kpis.dormantCount, data.kpis.balanceLines);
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

      <PanelEnrichment
        subject="les sorties de stock"
        points={seriesPoints}
        format={(value) => formatQty(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        previousTotal={previous?.kpis.issuesQty ?? null}
        stats={[
          {
            label: "Couverture",
            value: formatDays(data.kpis.coverageDays, locale),
            hint: `${formatInt(data.kpis.openLots, locale)} lots ouverts`,
          },
          {
            label: "DLC sous 7 j",
            value: formatQty(data.kpis.dlc7Qty, locale),
            hint: formatPct(dlc7Share, locale),
            tone: data.kpis.dlc7Qty > 0 ? "warning" : "success",
          },
        ]}
        alerts={[
          data.kpis.dlc7Qty > 0
            ? `${formatQty(data.kpis.dlc7Qty, locale)} unité(s) périment sous 7 jours.`
            : null,
          data.kpis.dormantCount > 0
            ? `${formatInt(data.kpis.dormantCount, locale)} produit(s) dormant(s) sur 90 jours.`
            : null,
        ]}
      />

      {previous ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <ComparativeKpiGrid
            title="Stock — actuel vs précédent"
            items={[
              {
                label: "Sorties de stock",
                current: data.kpis.issuesQty,
                reference: previous.kpis.issuesQty,
                format: (value) => formatQty(value, locale),
              },
              {
                label: "Stock physique",
                current: data.kpis.onHandQty,
                reference: previous.kpis.onHandQty,
                format: (value) => formatQty(value, locale),
              },
              {
                label: "Disponible",
                current: data.kpis.availableQty,
                reference: previous.kpis.availableQty,
                format: (value) => formatQty(value, locale),
              },
              {
                label: "Lots ouverts",
                current: data.kpis.openLots,
                reference: previous.kpis.openLots,
                format: (value) => formatInt(value, locale),
              },
              {
                label: "Produits dormants",
                current: data.kpis.dormantCount,
                reference: previous.kpis.dormantCount,
                format: (value) => formatInt(value, locale),
                invert: true,
              },
            ]}
          />
          <RadarCard
            title="Radar du stock"
            description="Profil période actuelle / période précédente (une échelle par axe)."
            axes={[
              { label: "Sorties" },
              { label: "Stock physique" },
              { label: "Disponible" },
              { label: "Réservé" },
              { label: "Lots ouverts" },
              { label: "Dormants" },
            ]}
            series={[
              {
                id: "current",
                label: "Période actuelle",
                tone: "accent",
                values: [
                  data.kpis.issuesQty,
                  data.kpis.onHandQty,
                  data.kpis.availableQty,
                  data.kpis.reservedQty,
                  data.kpis.openLots,
                  data.kpis.dormantCount,
                ],
              },
              {
                id: "previous",
                label: "Période précédente",
                tone: "warning",
                values: [
                  previous.kpis.issuesQty,
                  previous.kpis.onHandQty,
                  previous.kpis.availableQty,
                  previous.kpis.reservedQty,
                  previous.kpis.openLots,
                  previous.kpis.dormantCount,
                ],
              },
            ]}
            ariaLabel="Profil du stock : période actuelle comparée à la période précédente"
          />
        </div>
      ) : null}

      <CircularKpiRow
        title="Stock — ratios clés"
        description="Part du disponible, du réservé, des DLC proches et des produits dormants."
        items={[
          {
            label: "Disponible",
            display: formatPct(availableShare, locale),
            value: availableShare,
            hint: "du stock physique",
            tone: "success",
            ariaLabel: "Part du stock disponible dans le stock physique",
          },
          {
            label: "Réservé",
            display: formatPct(reservedShare, locale),
            value: reservedShare,
            hint: "du stock physique",
            tone: "accent",
            ariaLabel: "Part du stock réservé dans le stock physique",
          },
          {
            label: "DLC < 7 jours",
            display: formatQty(data.kpis.dlc7Qty, locale),
            value: dlc7Share,
            hint: formatPct(dlc7Share, locale),
            tone: data.kpis.dlc7Qty > 0 ? "warning" : "success",
            ariaLabel: "Part du stock dont la DLC est sous 7 jours",
          },
          {
            label: "DLC < 30 jours",
            display: formatQty(data.kpis.dlc30Qty, locale),
            value: dlc30Share,
            hint: formatPct(dlc30Share, locale),
            tone: "warning",
            ariaLabel: "Part du stock dont la DLC est sous 30 jours",
          },
          {
            label: "Dormants",
            display: formatInt(data.kpis.dormantCount, locale),
            value: dormantShare,
            hint: formatPct(dormantShare, locale),
            tone:
              data.kpis.dormantCount > 0 ? "danger" : "success",
            ariaLabel: "Part des lignes de stock dormantes",
          },
        ]}
      />

      {tab === "rotation" ? (
        <div className="space-y-4">
          <AnalyticsSection
            title="Rotation du stock"
            description="Quantités sorties sur la période — livraisons et ajustements d'issue."
            action={<ModuleLink href="/inventory" label="Ouvrir Stock" />}
          >
            {data.kpis.issuesQty > 0 ? (
              <ColumnChart
                points={data.series.map((row, index) => ({
                  label: formatBucket(row.bucket, granularity, locale),
                  value: row.issuesQty,
                  tone: zoneToneAt(index, analysis.zones) ?? "accent",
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
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.delivered,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const pctOf = (value: number, base: number): number | null =>
    base > 0 ? (value / base) * 100 : null;
  const successRate = pctOf(data.kpis.delivered, data.kpis.shipments);
  const failureRate = pctOf(data.kpis.failed, data.kpis.shipments);
  const topDriver = [...data.byDriver].sort(
    (a, b) => b.delivered - a.delivered,
  )[0];
  const topDriverShare = topDriver
    ? pctOf(topDriver.delivered, data.kpis.delivered)
    : null;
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

      <PanelEnrichment
        subject="les livraisons terminées"
        points={seriesPoints}
        format={(value) => formatInt(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        previousTotal={previous?.kpis.delivered ?? null}
        stats={[
          {
            label: "Ponctualité",
            value: formatPct(data.kpis.onTimeRate, locale),
            hint: "livrées à temps",
          },
          {
            label: "Taux d'échec",
            value: formatPct(failureRate, locale),
            hint: `${formatInt(data.kpis.failed, locale)} échec(s)`,
            tone: data.kpis.failed > 0 ? "warning" : "success",
          },
        ]}
        alerts={[
          data.kpis.failed > 0
            ? `${formatInt(data.kpis.failed, locale)} livraison(s) en échec sur la période.`
            : null,
          data.kpis.inProgress > 0
            ? `${formatInt(data.kpis.inProgress, locale)} expédition(s) encore en cours.`
            : null,
        ]}
      />

      {previous ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <ComparativeKpiGrid
            title="Livraison — actuel vs précédent"
            items={[
              {
                label: "Expéditions",
                current: data.kpis.shipments,
                reference: previous.kpis.shipments,
                format: (value) => formatInt(value, locale),
              },
              {
                label: "Livrées",
                current: data.kpis.delivered,
                reference: previous.kpis.delivered,
                format: (value) => formatInt(value, locale),
              },
              {
                label: "Échecs",
                current: data.kpis.failed,
                reference: previous.kpis.failed,
                format: (value) => formatInt(value, locale),
                invert: true,
              },
              {
                label: "Montant livré",
                current: data.kpis.amountDeliveredTnd,
                reference: previous.kpis.amountDeliveredTnd,
                format: (value) => formatMoney(value, locale),
              },
              {
                label: "Ponctualité",
                current: data.kpis.onTimeRate ?? 0,
                reference: previous.kpis.onTimeRate ?? 0,
                format: (value) => formatPct(value, locale),
              },
            ]}
          />
          <RadarCard
            title="Radar livraison"
            description="Profil période actuelle / période précédente (une échelle par axe)."
            axes={[
              { label: "Expéditions" },
              { label: "Livrées" },
              { label: "Échecs" },
              { label: "En cours" },
              { label: "Montant livré" },
              { label: "Ponctualité" },
            ]}
            series={[
              {
                id: "current",
                label: "Période actuelle",
                tone: "accent",
                values: [
                  data.kpis.shipments,
                  data.kpis.delivered,
                  data.kpis.failed,
                  data.kpis.inProgress,
                  data.kpis.amountDeliveredTnd,
                  data.kpis.onTimeRate ?? 0,
                ],
              },
              {
                id: "previous",
                label: "Période précédente",
                tone: "warning",
                values: [
                  previous.kpis.shipments,
                  previous.kpis.delivered,
                  previous.kpis.failed,
                  previous.kpis.inProgress,
                  previous.kpis.amountDeliveredTnd,
                  previous.kpis.onTimeRate ?? 0,
                ],
              },
            ]}
            ariaLabel="Profil de la livraison : période actuelle comparée à la période précédente"
          />
        </div>
      ) : null}

      <CircularKpiRow
        title="Livraison — taux clés"
        description="Ponctualité, réussite, échecs et concentration par livreur."
        items={[
          {
            label: "Ponctualité",
            display: formatPct(data.kpis.onTimeRate, locale),
            value: data.kpis.onTimeRate,
            hint: "livrées à temps",
            tone:
              data.kpis.onTimeRate == null
                ? "accent"
                : data.kpis.onTimeRate >= 90
                  ? "success"
                  : data.kpis.onTimeRate >= 70
                    ? "warning"
                    : "danger",
            ariaLabel: "Taux de livraisons à temps",
          },
          {
            label: "Réussite",
            display: formatPct(successRate, locale),
            value: successRate,
            hint: "livrées / expédiées",
            tone:
              successRate == null
                ? "accent"
                : successRate >= 90
                  ? "success"
                  : successRate >= 70
                    ? "warning"
                    : "danger",
            ariaLabel: "Part des expéditions livrées",
          },
          {
            label: "Échecs",
            display: formatPct(failureRate, locale),
            value: failureRate,
            hint: `${formatInt(data.kpis.failed, locale)} échec(s)`,
            tone: data.kpis.failed > 0 ? "danger" : "success",
            ariaLabel: "Part des expéditions en échec",
          },
          {
            label: "Top livreur",
            display: formatPct(topDriverShare, locale),
            value: topDriverShare,
            hint: topDriver?.driverLabel ?? "Non affecté",
            tone: "accent",
            ariaLabel: "Part du livreur le plus actif dans les livraisons",
          },
          {
            label: "En cours",
            display: formatInt(data.kpis.inProgress, locale),
            value: pctOf(data.kpis.inProgress, data.kpis.shipments),
            hint: "des expéditions",
            tone: "warning",
            ariaLabel: "Part des expéditions en cours",
          },
        ]}
      />

      {tab === "volumes" ? (
        <div className="space-y-4">
          <AnalyticsSection
            title="Livraisons terminées"
            description="Expéditions livrées par période."
            action={<ModuleLink href="/delivery" label="Ouvrir Livraison" />}
          >
            {data.kpis.delivered > 0 ? (
              <ColumnChart
                points={data.series.map((row, index) => ({
                  label: formatBucket(row.bucket, granularity, locale),
                  value: row.delivered,
                  tone: zoneToneAt(index, analysis.zones) ?? "accent",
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
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.orderedTnd,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const pctOf = (value: number, base: number): number | null =>
    base > 0 ? (value / base) * 100 : null;
  const receptionRate = pctOf(data.kpis.receivedTnd, data.kpis.orderedTnd);
  const lateShare = pctOf(data.kpis.lateCount, data.kpis.poCount);
  const openShare = pctOf(data.kpis.openCount, data.kpis.poCount);
  const topSupplier = [...data.topSuppliers].sort(
    (a, b) => b.orderedTnd - a.orderedTnd,
  )[0];
  const topSupplierShare = topSupplier
    ? pctOf(topSupplier.orderedTnd, data.kpis.orderedTnd)
    : null;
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

      <PanelEnrichment
        subject="les montants commandés"
        points={seriesPoints}
        format={(value) => formatMoney(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        previousTotal={previous?.kpis.orderedTnd ?? null}
        stats={[
          {
            label: "Taux de réception",
            value: formatPct(receptionRate, locale),
            hint: `${formatMoney(data.kpis.receivedTnd, locale)} reçus`,
          },
          {
            label: "Part en retard",
            value: formatPct(lateShare, locale),
            hint: `${formatInt(data.kpis.lateCount, locale)} cmd en retard`,
            tone: data.kpis.lateCount > 0 ? "warning" : "success",
          },
        ]}
        alerts={[
          data.kpis.lateCount > 0
            ? `${formatInt(data.kpis.lateCount, locale)} commande(s) fournisseur en retard.`
            : null,
        ]}
      />

      {previous ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <ComparativeKpiGrid
            title="Achats — actuel vs précédent"
            items={[
              {
                label: "Montant commandé",
                current: data.kpis.orderedTnd,
                reference: previous.kpis.orderedTnd,
                format: (value) => formatMoney(value, locale),
              },
              {
                label: "Montant reçu",
                current: data.kpis.receivedTnd,
                reference: previous.kpis.receivedTnd,
                format: (value) => formatMoney(value, locale),
              },
              {
                label: "Commandes",
                current: data.kpis.poCount,
                reference: previous.kpis.poCount,
                format: (value) => formatInt(value, locale),
              },
              {
                label: "En retard",
                current: data.kpis.lateCount,
                reference: previous.kpis.lateCount,
                format: (value) => formatInt(value, locale),
                invert: true,
              },
              {
                label: "Commandes ouvertes",
                current: data.kpis.openCount,
                reference: previous.kpis.openCount,
                format: (value) => formatInt(value, locale),
                invert: true,
              },
              {
                label: "Délai moyen",
                current: data.kpis.avgLeadDays ?? 0,
                reference: previous.kpis.avgLeadDays ?? 0,
                format: (value) => formatDays(value, locale),
                invert: true,
              },
            ]}
          />
          <RadarCard
            title="Radar des achats"
            description="Profil période actuelle / période précédente (une échelle par axe)."
            axes={[
              { label: "Montant commandé" },
              { label: "Montant reçu" },
              { label: "Commandes" },
              { label: "En retard" },
              { label: "Ouvertes" },
              { label: "Délai moyen" },
            ]}
            series={[
              {
                id: "current",
                label: "Période actuelle",
                tone: "accent",
                values: [
                  data.kpis.orderedTnd,
                  data.kpis.receivedTnd,
                  data.kpis.poCount,
                  data.kpis.lateCount,
                  data.kpis.openCount,
                  data.kpis.avgLeadDays ?? 0,
                ],
              },
              {
                id: "previous",
                label: "Période précédente",
                tone: "warning",
                values: [
                  previous.kpis.orderedTnd,
                  previous.kpis.receivedTnd,
                  previous.kpis.poCount,
                  previous.kpis.lateCount,
                  previous.kpis.openCount,
                  previous.kpis.avgLeadDays ?? 0,
                ],
              },
            ]}
            ariaLabel="Profil des achats : période actuelle comparée à la période précédente"
          />
        </div>
      ) : null}

      <CircularKpiRow
        title="Achats — taux clés"
        description="Réception, retards, commandes ouvertes et concentration fournisseur."
        items={[
          {
            label: "Réceptionné",
            display: formatPct(receptionRate, locale),
            value: receptionRate,
            hint: "reçu / commandé",
            tone:
              receptionRate == null
                ? "accent"
                : receptionRate >= 80
                  ? "success"
                  : "warning",
            ariaLabel: "Part des montants commandés déjà reçus",
          },
          {
            label: "Retards",
            display: formatInt(data.kpis.lateCount, locale),
            value: lateShare,
            hint: formatPct(lateShare, locale),
            tone: data.kpis.lateCount > 0 ? "danger" : "success",
            ariaLabel: "Part des commandes en retard",
          },
          {
            label: "Commandes ouvertes",
            display: formatInt(data.kpis.openCount, locale),
            value: openShare,
            hint: formatPct(openShare, locale),
            tone: "warning",
            ariaLabel: "Part des commandes encore ouvertes",
          },
          {
            label: "Top fournisseur",
            display: formatPct(topSupplierShare, locale),
            value: topSupplierShare,
            hint: topSupplier?.name ?? "—",
            tone: "accent",
            ariaLabel: "Part du premier fournisseur dans les montants commandés",
          },
        ]}
      />

      {tab === "montants" ? (
        <div className="space-y-4">
          <AnalyticsSection
            title="Commandes fournisseurs"
            description="Montants commandés sur la période (lignes réelles)."
            action={<ModuleLink href="/procurement" label="Ouvrir Achats" />}
          >
            {data.kpis.poCount > 0 ? (
              <ColumnChart
                points={data.series.map((row, index) => ({
                  label: formatBucket(row.bucket, granularity, locale),
                  value: row.orderedTnd,
                  tone: zoneToneAt(index, analysis.zones) ?? "accent",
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

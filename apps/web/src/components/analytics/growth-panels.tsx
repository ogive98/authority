"use client";

import { useMemo, useState } from "react";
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
} from "@/components/a";
import {
  BarList,
  ColumnChart,
  DonutChart,
  TrendChart,
} from "@/components/analytics/charts";
import { AnalyticsSection } from "@/components/analytics/analytics-visibility";
import {
  CircularKpiRow,
  PanelEnrichment,
  RadarCard,
} from "@/components/analytics/insight-enrichment";
import { analyzeSeries } from "@/lib/analytics-insight";
import type {
  AnalyticsGranularity,
  AnalyticsLoadState,
  ConsumablesStats,
  CustomerProductStats,
  PaymentsStats,
} from "@/lib/analytics";
import {
  downloadCsv,
  formatBucket,
  formatInt,
  formatMoney,
  formatPct,
  formatQty,
} from "@/lib/analytics-format";
import { softSelect } from "@/lib/d294-ui";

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

export function PaymentsPanel({
  state,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<PaymentsStats>;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  const resolved = stateMessage(state, onRetry);
  if (resolved.kind === "loading") return <ASkeleton className="h-72 w-full" />;
  if (resolved.kind === "error") return <>{resolved.node}</>;
  const data = resolved.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Finance inactif"
        description="Activez Finance pour analyser les encaissements par mode de paiement."
      />
    );
  }

  const methodBars = data.byMethod
    .filter((row) => row.amountTnd > 0)
    .map((row) => ({ label: row.label, value: row.amountTnd }));
  const donut = data.byMethod
    .filter((row) => row.amountTnd > 0)
    .map((row) => ({ label: row.label, value: row.amountTnd }));
  const cashPoints = data.series.map((row) => ({
    label: formatBucket(row.bucket, granularity, locale),
    value: row.cashTnd,
    tone: "success" as const,
  }));
  const chequePoints = data.series.map((row) => ({
    label: formatBucket(row.bucket, granularity, locale),
    value: row.chequeTnd,
    tone: "accent" as const,
  }));
  const transferPoints = data.series.map((row) => ({
    label: formatBucket(row.bucket, granularity, locale),
    value: row.transferTnd,
    tone: "warning" as const,
  }));
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.totalTnd,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const topCustomer = data.topCustomers[0];
  const topCustomerShare =
    topCustomer && data.kpis.totalTnd > 0
      ? (topCustomer.amountTnd / data.kpis.totalTnd) * 100
      : null;
  const methodShare = (method: string): number | null => {
    const row = data.byMethod.find((entry) => entry.method === method);
    return row ? row.sharePct : null;
  };

  const exportCsv = () => {
    downloadCsv(
      `paiements-${data.range.from}-${data.range.to}.csv`,
      [
        ["Section", "Libellé", "Montant TND", "Détail"],
        ...data.byMethod.map((row) => [
          "Mode",
          row.label,
          row.amountTnd,
          `${row.count} règlements · ${row.sharePct} %`,
        ]),
        ...data.series.map((row) => [
          "Période",
          row.bucket,
          row.totalTnd,
          `Espèces ${row.cashTnd} · Chèque ${row.chequeTnd} · Virement ${row.transferTnd}`,
        ]),
        ...data.topCustomers.map((row) => [
          "Client",
          row.name,
          row.amountTnd,
          `${row.count} règlements`,
        ]),
      ],
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Encaissé clients"
          value={formatMoney(data.kpis.totalTnd, locale)}
          delta={`${formatInt(data.kpis.count, locale)} règlements`}
        />
        <AKpiCard
          label="Panier moyen"
          value={formatMoney(data.kpis.avgTicketTnd ?? 0, locale)}
          delta="par règlement"
        />
        <AKpiCard
          label="Liquide"
          value={formatPct(data.kpis.cashSharePct, locale)}
          delta={`Chèque ${formatPct(data.kpis.chequeSharePct, locale)} · Virement ${formatPct(data.kpis.transferSharePct, locale)}`}
        />
        <AKpiCard
          label="Décaissé fournisseurs"
          value={formatMoney(data.kpis.apTotalTnd, locale)}
          delta={`${formatInt(data.kpis.apCount, locale)} paiements`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection title="Répartition par mode" description="Espèces, chèque, virement, carte, traite.">
          <DonutChart
            items={donut}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Encaissements par mode de paiement"
            centerLabel="Encaissé"
            emptyLabel="Aucun encaissement sur la période."
          />
          <BarList
            items={methodBars}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Détail par mode de paiement"
          />
        </AnalyticsSection>

        <AnalyticsSection title="Encaissements dans le temps" description="Total sur la période, échelle partagée.">
          <TrendChart
            points={data.series.map((row) => ({
              label: formatBucket(row.bucket, granularity, locale),
              value: row.totalTnd,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Total encaissé par période"
            zones={analysis.zones}
            detail={(index) => {
              const row = data.series[index];
              if (!row) return [];
              return [
                { label: "Total", value: formatMoney(row.totalTnd, locale) },
                { label: "Liquide", value: formatMoney(row.cashTnd, locale) },
                { label: "Chèque", value: formatMoney(row.chequeTnd, locale) },
                { label: "Virement", value: formatMoney(row.transferTnd, locale) },
              ];
            }}
          />
        </AnalyticsSection>
      </div>

      <PanelEnrichment
        subject="les encaissements clients"
        points={seriesPoints}
        format={(value) => formatMoney(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        stats={[
          {
            label: "Panier moyen",
            value:
              data.kpis.avgTicketTnd != null
                ? formatMoney(data.kpis.avgTicketTnd, locale)
                : "—",
            hint: "par règlement",
          },
          {
            label: "Top client",
            value:
              topCustomerShare != null
                ? `${topCustomerShare.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`
                : "—",
            hint: topCustomer?.name ?? "—",
            tone: "success",
          },
        ]}
        notes={[
          data.kpis.apCount > 0
            ? `Décaissements fournisseurs sur la période : ${formatMoney(data.kpis.apTotalTnd, locale)} (${formatInt(data.kpis.apCount, locale)} paiements).`
            : null,
        ]}
      />

      <CircularKpiRow
        title="Paiements — mix des modes"
          description="Part de chaque mode dans le total encaissé."
          items={[
            {
              label: "Espèces",
              display: formatPct(data.kpis.cashSharePct, locale),
              value: data.kpis.cashSharePct,
              hint: "du total encaissé",
              tone: "success",
              ariaLabel: "Part des espèces dans les encaissements",
            },
            {
              label: "Chèque",
              display: formatPct(data.kpis.chequeSharePct, locale),
              value: data.kpis.chequeSharePct,
              hint: "du total encaissé",
              tone: "accent",
              ariaLabel: "Part des chèques dans les encaissements",
            },
            {
              label: "Virement",
              display: formatPct(data.kpis.transferSharePct, locale),
              value: data.kpis.transferSharePct,
              hint: "du total encaissé",
              tone: "warning",
              ariaLabel: "Part des virements dans les encaissements",
            },
            {
              label: "Carte",
              display: formatPct(methodShare("CARD"), locale),
              value: methodShare("CARD"),
              hint: "du total encaissé",
              tone: "accent",
              ariaLabel: "Part de la carte dans les encaissements",
            },
            {
              label: "Top client",
              display:
                topCustomerShare != null
                  ? `${topCustomerShare.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`
                  : "—",
              value: topCustomerShare,
              hint: topCustomer?.name ?? "—",
              tone: "danger",
              ariaLabel: "Part du premier client dans les encaissements",
            },
          ]}
        />
      <RadarCard
        title="Radar des modes de paiement"
        description="Part de chaque mode dans le total encaissé (espèces, chèque, virement, carte, traite, autre)."
        axes={[
              { label: "Espèces" },
              { label: "Chèque" },
              { label: "Virement" },
              { label: "Carte" },
              { label: "Traite" },
              { label: "Autre" },
            ]}
            series={[
              {
                id: "mix",
                label: "Part du total (%)",
                tone: "accent",
                values: [
                  methodShare("CASH") ?? 0,
                  methodShare("CHEQUE") ?? 0,
                  methodShare("BANK_TRANSFER") ?? 0,
                  methodShare("CARD") ?? 0,
                  methodShare("BILL_OF_EXCHANGE") ?? 0,
                  methodShare("OTHER") ?? 0,
                ],
              },
            ]}
            ariaLabel="Répartition des encaissements par mode de paiement"
            formatValue={(value) => formatPct(value, locale)}
          />

      <div className="grid gap-4 lg:grid-cols-3">
        <AnalyticsSection title="Liquide" description="Encaissements espèces.">
          <ColumnChart
            points={cashPoints}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Encaissements en espèces"
          />
        </AnalyticsSection>
        <AnalyticsSection title="Chèque" description="Encaissements par chèque.">
          <ColumnChart
            points={chequePoints}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Encaissements par chèque"
          />
        </AnalyticsSection>
        <AnalyticsSection title="Virement" description="Virements bancaires reçus.">
          <ColumnChart
            points={transferPoints}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Encaissements par virement"
          />
        </AnalyticsSection>
      </div>

      <AnalyticsSection
        title="Top clients encaisseurs"
        description="Les dix premiers clients sur la période."
        action={
          <AButton variant="ghost" onClick={exportCsv}>
            Exporter CSV
          </AButton>
        }
      >
        {data.topCustomers.length === 0 ? (
          <AEmptyState title="Aucun client" description="Aucun encaissement sur la période." />
        ) : (
          <ASoftTable className="min-w-[30rem]">
            <ASoftThead>
              <tr>
                <ASoftTh>Client</ASoftTh>
                <ASoftTh>Règlements</ASoftTh>
                <ASoftTh>Montant</ASoftTh>
              </tr>
            </ASoftThead>
            <tbody>
              {data.topCustomers.map((row) => (
                <ASoftTr key={row.customerId}>
                  <ASoftTd>{row.name}</ASoftTd>
                  <ASoftTd className="a-tabular">{formatInt(row.count, locale)}</ASoftTd>
                  <ASoftTd className="a-tabular">{formatMoney(row.amountTnd, locale)}</ASoftTd>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
        )}
      </AnalyticsSection>
    </div>
  );
}

export function CustomerProductsPanel({
  state,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<CustomerProductStats>;
  locale: string;
  onRetry: () => void;
}) {
  const resolved = stateMessage(state, onRetry);
  if (resolved.kind === "loading") return <ASkeleton className="h-72 w-full" />;
  if (resolved.kind === "error") return <>{resolved.node}</>;
  const data = resolved.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Ventes inactif"
        description="Activez Ventes pour analyser les achats clients par produit."
      />
    );
  }

  const topProduct = data.topProducts[0];
  const topCustomer = data.topCustomers[0];
  const shareOf = (value: number | undefined) =>
    value != null && data.kpis.amountTnd > 0
      ? (value / data.kpis.amountTnd) * 100
      : null;
  const topProductShare = shareOf(topProduct?.amountTnd);
  const topCustomerShare = shareOf(topCustomer?.amountTnd);
  const top3CustomersShare = shareOf(
    data.topCustomers
      .slice(0, 3)
      .reduce((sum, row) => sum + row.amountTnd, 0),
  );
  const avgPerCouple =
    data.kpis.lines > 0 ? data.kpis.amountTnd / data.kpis.lines : null;
  const pctText = (value: number | null) =>
    value == null
      ? "—"
      : `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
  const reportLines: string[] = [
    `Volume : ${formatMoney(data.kpis.amountTnd, locale)} sur ${formatInt(data.kpis.customers, locale)} client(s) et ${formatInt(data.kpis.products, locale)} produit(s) (${formatInt(data.kpis.lines, locale)} lignes).`,
    topProduct
      ? `Top produit : ${topProduct.name} avec ${formatMoney(topProduct.amountTnd, locale)} (${pctText(topProductShare)} du CA, ${formatQty(topProduct.qty, locale)} unités).`
      : "Aucun produit vendu sur la période.",
    topCustomer
      ? `Top client : ${topCustomer.name} avec ${formatMoney(topCustomer.amountTnd, locale)} (${pctText(topCustomerShare)} du CA).`
      : "Aucun client acheteur sur la période.",
    `Concentration : les 3 premiers clients représentent ${pctText(top3CustomersShare)} du chiffre d'affaires.`,
    avgPerCouple != null
      ? `Panier moyen par ligne : ${formatMoney(avgPerCouple, locale)}.`
      : "Panier moyen non calculable (aucune ligne).",
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Chiffre d'affaires"
          value={formatMoney(data.kpis.amountTnd, locale)}
          delta={`${formatInt(data.kpis.lines, locale)} lignes`}
        />
        <AKpiCard
          label="Quantité vendue"
          value={formatQty(data.kpis.qty, locale)}
          delta={`${formatInt(data.kpis.products, locale)} produits`}
        />
        <AKpiCard
          label="Clients acheteurs"
          value={formatInt(data.kpis.customers, locale)}
          delta="sur la période"
        />
        <AKpiCard
          label="Couples client × produit"
          value={formatInt(data.rows.length, locale)}
          delta="tableau détaillé"
        />
      </div>

      <AnalyticsSection
        title="Rapport express"
        description="Lecture automatique des ventes croisées client × produit sur la période."
      >
        <ul className="space-y-1.5">
          {reportLines.map((line, index) => (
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

      <CircularKpiRow
        title="Clients × produits — concentration"
        description="Poids du premier produit, du premier client et des trois premiers clients."
        items={[
          {
            label: "Top produit",
            display: pctText(topProductShare),
            value: topProductShare,
            hint: topProduct?.name ?? "—",
            tone: "success",
            ariaLabel: "Part du premier produit dans le chiffre d'affaires",
          },
          {
            label: "Top client",
            display: pctText(topCustomerShare),
            value: topCustomerShare,
            hint: topCustomer?.name ?? "—",
            tone: "accent",
            ariaLabel: "Part du premier client dans le chiffre d'affaires",
          },
          {
            label: "Top 3 clients",
            display: pctText(top3CustomersShare),
            value: top3CustomersShare,
            hint: "du chiffre d'affaires",
            tone:
              top3CustomersShare == null
                ? "accent"
                : top3CustomersShare >= 80
                  ? "warning"
                  : "success",
            ariaLabel: "Part des trois premiers clients dans le chiffre d'affaires",
          },
          {
            label: "Produits vendus",
            display: formatInt(data.kpis.products, locale),
            value: null,
            hint: `${formatInt(data.kpis.customers, locale)} clients`,
            tone: "accent",
            ariaLabel: "Nombre de produits vendus",
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection title="Top produits" description="Par montant vendu.">
          <BarList
            items={data.topProducts.map((row) => ({
              label: row.sku ? `${row.sku} · ${row.name}` : row.name,
              value: row.amountTnd,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Produits les plus vendus"
            emptyLabel="Aucune vente sur la période."
          />
        </AnalyticsSection>
        <AnalyticsSection title="Top clients" description="Par montant acheté.">
          <BarList
            items={data.topCustomers.map((row) => ({
              label: row.name,
              value: row.amountTnd,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Clients les plus acheteurs"
            emptyLabel="Aucun client sur la période."
          />
        </AnalyticsSection>
      </div>

      <AnalyticsSection
        title="Achats client × produit"
        description="Matrice des quantités et montants par couple client / produit."
      >
        {data.rows.length === 0 ? (
          <AEmptyState title="Aucune ligne" description="Ajustez les filtres ou la période." />
        ) : (
          <ASoftTable className="min-w-[52rem]">
            <ASoftThead>
              <tr>
                <ASoftTh>Client</ASoftTh>
                <ASoftTh>Produit</ASoftTh>
                <ASoftTh>Quantité</ASoftTh>
                <ASoftTh>Prix moyen</ASoftTh>
                <ASoftTh>Montant</ASoftTh>
                <ASoftTh>Lignes</ASoftTh>
              </tr>
            </ASoftThead>
            <tbody>
              {data.rows.map((row) => (
                <ASoftTr key={`${row.customerId}-${row.productId}`}>
                  <ASoftTd>{row.customerName}</ASoftTd>
                  <ASoftTd>
                    {row.productSku ? (
                      <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        {row.productSku} ·{" "}
                      </span>
                    ) : null}
                    {row.productName}
                  </ASoftTd>
                  <ASoftTd className="a-tabular">{formatQty(row.qty, locale)}</ASoftTd>
                  <ASoftTd className="a-tabular">
                    {row.avgUnitPrice === null ? "—" : formatMoney(row.avgUnitPrice, locale)}
                  </ASoftTd>
                  <ASoftTd className="a-tabular">{formatMoney(row.amountTnd, locale)}</ASoftTd>
                  <ASoftTd className="a-tabular text-a-fg-subtle">{row.lines}</ASoftTd>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
        )}
      </AnalyticsSection>
    </div>
  );
}

export function ConsumablesPanel({
  state,
  products,
  onSaveConfig,
  saving,
  canConfig,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<ConsumablesStats>;
  products: { id: string; sku: string; name: string }[];
  onSaveConfig: (productIds: string[]) => Promise<string | null>;
  saving: boolean;
  canConfig: boolean;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  const resolved = stateMessage(state, onRetry);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selection, setSelection] = useState("");
  const data = resolved.kind === "ok" ? resolved.data : null;
  const configured = useMemo(
    () => new Set(data?.config.productIds ?? []),
    [data],
  );
  const available = useMemo(
    () => products.filter((product) => !configured.has(product.id)),
    [products, configured],
  );

  if (resolved.kind === "loading") return <ASkeleton className="h-72 w-full" />;
  if (resolved.kind === "error") return <>{resolved.node}</>;
  if (!data) return null;

  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.orderedTnd,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const receptionRate =
    data.kpis.orderedTnd > 0
      ? (data.kpis.receivedTnd / data.kpis.orderedTnd) * 100
      : null;
  const topConsumable = data.byProduct[0];
  const topConsumableShare =
    topConsumable && data.kpis.orderedTnd > 0
      ? (topConsumable.orderedTnd / data.kpis.orderedTnd) * 100
      : null;
  const pctText = (value: number | null) =>
    value == null
      ? "—"
      : `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;

  const save = async (ids: string[]) => {
    setError(null);
    setNotice(null);
    const failure = await onSaveConfig(ids);
    if (failure) {
      setError(failure);
      return;
    }
    setNotice("Configuration enregistrée.");
  };

  return (
    <div className="space-y-4">
      {!data.available ? (
        <AEmptyState
          title="Module Achats inactif"
          description="Les consommables s'appuient sur les commandes fournisseurs."
        />
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Produits suivis"
          value={formatInt(data.kpis.products, locale)}
          delta="configurables"
        />
        <AKpiCard
          label="Commandes"
          value={formatInt(data.kpis.orders, locale)}
          delta="sur la période"
        />
        <AKpiCard
          label="Acheté"
          value={formatMoney(data.kpis.orderedTnd, locale)}
          delta={`${formatMoney(data.kpis.receivedTnd, locale)} reçus`}
        />
        <AKpiCard
          label="Quantité reçue"
          value={formatQty(data.kpis.receivedQty, locale)}
          delta="toutes unités"
        />
      </div>

      <AnalyticsSection
        title="Produits suivis"
        description="Papier, javel, carburant… ajoutez un produit dès sa création."
      >
        {canConfig ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
              Ajouter un produit
              <select
                className={softSelect}
                value={selection}
                onChange={(event) => setSelection(event.target.value)}
              >
                <option value="">— Choisir —</option>
                {available.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.sku} · {product.name}
                  </option>
                ))}
              </select>
            </label>
            <AButton
              variant="secondary"
              disabled={!selection || saving}
              onClick={() => {
                void save([...data.config.productIds, selection]);
                setSelection("");
              }}
            >
              Ajouter
            </AButton>
          </div>
        ) : (
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            Configuration réservée aux administrateurs société.
          </p>
        )}

        {data.config.products.length === 0 ? (
          <p className="mt-3 text-[length:var(--a-text-sm)] text-a-fg-subtle">
            Aucun consommable suivi pour l&apos;instant.
          </p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {data.config.products.map((product) => (
              <li
                key={product.id}
                className="inline-flex items-center gap-2 rounded-full bg-a-surface-2 px-3 py-1 text-[length:var(--a-text-xs)]"
              >
                <span className="a-mono text-a-fg-subtle">{product.sku}</span>
                {product.name}
                {canConfig ? (
                  <button
                    type="button"
                    className="text-a-fg-subtle hover:text-a-danger-fg"
                    disabled={saving}
                    onClick={() =>
                      void save(
                        data.config.productIds.filter(
                          (id) => id !== product.id,
                        ),
                      )
                    }
                    aria-label={`Retirer ${product.name}`}
                  >
                    ×
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {error ? (
          <p className="mt-2 text-[length:var(--a-text-xs)] text-a-danger-fg" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="mt-2 text-[length:var(--a-text-xs)] text-a-success-fg" role="status">
            {notice}
          </p>
        ) : null}
      </AnalyticsSection>

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection title="Achats de consommables" description="Montant commandé par période.">
          <TrendChart
            points={data.series.map((row) => ({
              label: formatBucket(row.bucket, granularity, locale),
              value: row.orderedTnd,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Achats de consommables par période"
            zones={analysis.zones}
            detail={(index) => {
              const row = data.series[index];
              if (!row) return [];
              return [
                { label: "Commandé", value: formatMoney(row.orderedTnd, locale) },
                { label: "Reçu", value: formatQty(row.receivedQty, locale) },
              ];
            }}
          />
        </AnalyticsSection>
        <AnalyticsSection title="Détail par produit" description="Commandé, reçu et nombre de commandes.">
          {data.byProduct.length === 0 ? (
            <AEmptyState title="Aucun achat" description="Aucune commande sur la période." />
          ) : (
            <ASoftTable className="min-w-[32rem]">
              <ASoftThead>
                <tr>
                  <ASoftTh>Produit</ASoftTh>
                  <ASoftTh>Commandé</ASoftTh>
                  <ASoftTh>Reçu</ASoftTh>
                  <ASoftTh>Montant</ASoftTh>
                  <ASoftTh>Cmd</ASoftTh>
                </tr>
              </ASoftThead>
              <tbody>
                {data.byProduct.map((row) => (
                  <ASoftTr key={row.productId}>
                    <ASoftTd>
                      {row.sku ? (
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          {row.sku} ·{" "}
                        </span>
                      ) : null}
                      {row.name}
                    </ASoftTd>
                    <ASoftTd className="a-tabular">{formatQty(row.orderedQty, locale)}</ASoftTd>
                    <ASoftTd className="a-tabular">{formatQty(row.receivedQty, locale)}</ASoftTd>
                    <ASoftTd className="a-tabular">{formatMoney(row.orderedTnd, locale)}</ASoftTd>
                    <ASoftTd className="a-tabular text-a-fg-subtle">{row.orders}</ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )}
        </AnalyticsSection>
      </div>

      <PanelEnrichment
        subject="les achats de consommables"
        points={seriesPoints}
        format={(value) => formatMoney(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        stats={[
          {
            label: "Taux de réception",
            value: pctText(receptionRate),
            hint: "reçu / commandé",
            tone:
              receptionRate == null
                ? "neutral"
                : receptionRate >= 80
                  ? "success"
                  : "warning",
          },
          {
            label: "Top consommable",
            value: pctText(topConsumableShare),
            hint: topConsumable?.name ?? "—",
            tone: "success",
          },
        ]}
        alerts={[
          data.kpis.orders > 0 && data.kpis.receivedTnd === 0
            ? "Aucune réception enregistrée sur la période."
            : null,
        ]}
      />

      <CircularKpiRow
        title="Consommables — réception et concentration"
        description="Part des montants reçus et poids du premier consommable."
        items={[
          {
            label: "Réceptionné",
            display: pctText(receptionRate),
            value: receptionRate,
            hint: `${formatMoney(data.kpis.receivedTnd, locale)} reçus`,
            tone:
              receptionRate == null
                ? "accent"
                : receptionRate >= 80
                  ? "success"
                  : "warning",
            ariaLabel: "Part des consommables commandés déjà reçus",
          },
          {
            label: "Top consommable",
            display: pctText(topConsumableShare),
            value: topConsumableShare,
            hint: topConsumable?.name ?? "—",
            tone: "accent",
            ariaLabel: "Part du premier consommable dans les achats",
          },
          {
            label: "Produits suivis",
            display: formatInt(data.kpis.products, locale),
            value: null,
            hint: `${formatInt(data.kpis.orders, locale)} commandes`,
            tone: "accent",
            ariaLabel: "Nombre de consommables suivis",
          },
        ]}
      />
    </div>
  );
}

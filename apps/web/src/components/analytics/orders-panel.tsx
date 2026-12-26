"use client";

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
  GaugeChart,
  HeatmapChart,
  TrendChart,
} from "@/components/analytics/charts";
import { AnalyticsSection } from "@/components/analytics/analytics-visibility";
import {
  ComparativeKpiGrid,
  PanelEnrichment,
  RadarCard,
} from "@/components/analytics/insight-enrichment";
import { analyzeSeries } from "@/lib/analytics-insight";
import type { ChartTone } from "@/components/analytics/charts";
import { WEEKDAY_LABELS } from "@/components/analytics/domain-panels";
import type {
  AnalyticsGranularity,
  AnalyticsLoadState,
  OrderStats,
} from "@/lib/analytics";
import {
  downloadCsv,
  formatBucket,
  formatInt,
  formatMoney,
  formatPct,
  formatQty,
} from "@/lib/analytics-format";
import { formatIntlNumber } from "@/lib/i18n/format";

type Threshold = OrderStats["thresholds"][number];

const THRESHOLD_LABELS: Record<Threshold["key"], string> = {
  orders: "Commandes",
  amountTnd: "Montant",
  qty: "Quantité",
  avgBasketTnd: "Panier moyen",
};

const TONE_TEXT: Record<ChartTone, string> = {
  accent: "text-a-accent",
  success: "text-a-success",
  warning: "text-a-warning",
  danger: "text-a-danger",
  info: "text-a-info",
  signal: "text-a-signal",
};

const TONE_DOT: Record<ChartTone, string> = {
  accent: "bg-a-accent",
  success: "bg-a-success",
  warning: "bg-a-warning",
  danger: "bg-a-danger",
  info: "bg-a-info",
  signal: "bg-a-signal",
};

function statusTone(
  status: Threshold["status"],
): "success" | "warning" | "danger" {
  return status === "above"
    ? "success"
    : status === "below"
      ? "danger"
      : "warning";
}

function statusLabel(status: Threshold["status"]): string {
  return status === "above"
    ? "Au-dessus du seuil"
    : status === "below"
      ? "Sous le seuil"
      : "Dans la bande neutre";
}

function deltaText(deltaPct: number | null, locale: string): string {
  if (deltaPct == null) return "—";
  const formatted = formatIntlNumber(Math.abs(deltaPct), locale, {
    maximumFractionDigits: 1,
  });
  return `${deltaPct > 0 ? "+" : deltaPct < 0 ? "−" : ""}${formatted} %`;
}

function bucketTone(
  current: number,
  previous: number,
  bandPct: number,
): ChartTone {
  if (previous <= 0) return current > 0 ? "success" : "warning";
  const pct = ((current - previous) / previous) * 100;
  return pct >= bandPct
    ? "success"
    : pct <= -bandPct
      ? "danger"
      : "warning";
}

function gaugeTone(
  value: number | null,
  good: number,
  warn: number,
  invert = false,
): ChartTone {
  if (value == null) return "warning";
  if (invert) {
    return value <= good ? "success" : value <= warn ? "warning" : "danger";
  }
  return value >= good ? "success" : value >= warn ? "warning" : "danger";
}

function thresholdValue(
  key: Threshold["key"],
  value: number,
  locale: string,
): string {
  if (key === "amountTnd" || key === "avgBasketTnd") {
    return formatMoney(value, locale);
  }
  if (key === "qty") return formatQty(value, locale);
  return formatInt(value, locale);
}

function GaugeTile({
  title,
  hint,
  value,
  display,
  tone,
  ariaLabel,
}: {
  title: string;
  hint: string;
  value: number | null;
  display: string;
  tone: ChartTone;
  ariaLabel: string;
}) {
  return (
    <div className="rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 p-3">
      <p className="text-[11px] font-medium text-a-fg-muted">{title}</p>
      <div className="mt-1 flex justify-center">
        <GaugeChart
          value={value}
          tone={tone}
          size={132}
          ariaLabel={ariaLabel}
          formatValue={() => display}
        />
      </div>
      <p className="mt-1 text-center text-[10px] text-a-fg-subtle">{hint}</p>
    </div>
  );
}

export function OrdersPanel({
  state,
  granularity,
  locale,
  onRetry,
}: {
  state: AnalyticsLoadState<OrderStats>;
  granularity: AnalyticsGranularity;
  locale: string;
  onRetry: () => void;
}) {
  if (state.kind === "loading" || state.kind === "idle") {
    return <ASkeleton className="h-72 w-full" />;
  }
  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }
  if (state.kind === "error") {
    return <AErrorState message={state.message} retryable onRetry={onRetry} />;
  }
  const data = state.data;
  if (!data.available) {
    return (
      <AEmptyState
        title="Module Ventes inactif"
        description="Activez Ventes pour suivre les prises de commandes."
      />
    );
  }

  const threshold = (key: Threshold["key"]) =>
    data.thresholds.find((row) => row.key === key);
  const tOrders = threshold("orders");
  const tAmount = threshold("amountTnd");
  const tQty = threshold("qty");
  const tBasket = threshold("avgBasketTnd");

  const trendPoints = data.series.map((row) => ({
    label: formatBucket(row.bucket, granularity, locale),
    value: row.orders,
  }));
  const orderPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.orders,
  }));
  const analysis = analyzeSeries(orderPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const columns = data.series.map((row, index) => ({
    label: formatBucket(row.bucket, granularity, locale),
    value: row.amountTnd,
    tone: bucketTone(
      row.amountTnd,
      data.previousSeries[index]?.amountTnd ?? 0,
      data.bandPct,
    ),
  }));
  const weekdayAverage =
    data.byWeekday.reduce((sum, row) => sum + row.orders, 0) / 7;
  const weekdayPoints = data.byWeekday.map(
    (row): { label: string; value: number; tone: ChartTone } => ({
      label: WEEKDAY_LABELS[row.weekday - 1] ?? String(row.weekday),
      value: row.orders,
      tone:
        row.orders >= weekdayAverage
          ? "success"
          : row.orders >= weekdayAverage * 0.5
            ? "warning"
            : "danger",
    }),
  );
  const referenceValue = data.previousSeries.length
    ? data.previous.orders / data.previousSeries.length
    : 0;

  const attainment =
    data.previous.amountTnd > 0
      ? (data.kpis.amountTnd / data.previous.amountTnd) * 100
      : null;
  const peakWeekday =
    data.peak.weekday != null
      ? (WEEKDAY_LABELS[data.peak.weekday - 1] ?? String(data.peak.weekday))
      : null;

  const exportCsv = () => {
    downloadCsv(
      `statistiques-commandes-${data.range.from}-${data.range.to}.csv`,
      [
        [
          "Période",
          "Commandes",
          "Montant TND",
          "Commandes période préc.",
          "Montant période préc.",
        ],
        ...data.series.map((row, index) => [
          row.bucket,
          row.orders,
          row.amountTnd,
          data.previousSeries[index]?.orders ?? 0,
          data.previousSeries[index]?.amountTnd ?? 0,
        ]),
        ["Produit", "SKU", "Quantité", "Montant TND", "Part %"],
        ...data.byProduct.map((row) => [
          row.name ?? "",
          row.sku ?? "",
          row.qty,
          row.amountTnd,
          row.share,
        ]),
        ["Client", "Commandes", "Montant TND", "Panier moyen", "Part %"],
        ...data.byCustomer.map((row) => [
          row.name ?? row.code ?? "",
          row.orders,
          row.amountTnd,
          row.avgBasketTnd,
          row.share,
        ]),
        ["Seuil", "Période", "Période préc.", "Écart %", "Statut"],
        ...data.thresholds.map((row) => [
          THRESHOLD_LABELS[row.key],
          row.current,
          row.previous,
          row.deltaPct ?? "",
          statusLabel(row.status),
        ]),
      ],
    );
  };

  return (
    <div className="space-y-4">
      <AnalyticsSection
        title="Prises de commandes"
        description={`Commandes confirmées sur la période — seuils ±${data.bandPct} % comparés à la période précédente.`}
        action={
          <AButton
            type="button"
            size="sm"
            variant="outline"
            onClick={exportCsv}
          >
            Exporter CSV
          </AButton>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <AKpiCard
            label="Commandes"
            value={formatInt(data.kpis.orders, locale)}
            delta={deltaText(tOrders?.deltaPct ?? null, locale)}
            deltaTone={tOrders ? statusTone(tOrders.status) : "neutral"}
          />
          <AKpiCard
            label="Montant des prises"
            value={formatMoney(data.kpis.amountTnd, locale)}
            delta={deltaText(tAmount?.deltaPct ?? null, locale)}
            deltaTone={tAmount ? statusTone(tAmount.status) : "neutral"}
          />
          <AKpiCard
            label="Quantité commandée"
            value={formatQty(data.kpis.qty, locale)}
            delta={deltaText(tQty?.deltaPct ?? null, locale)}
            deltaTone={tQty ? statusTone(tQty.status) : "neutral"}
          />
          <AKpiCard
            label="Panier moyen"
            value={formatMoney(data.kpis.avgBasketTnd, locale)}
            delta={deltaText(tBasket?.deltaPct ?? null, locale)}
            deltaTone={tBasket ? statusTone(tBasket.status) : "neutral"}
          />
          <AKpiCard
            label="Clients actifs"
            value={formatInt(data.kpis.customers, locale)}
            delta={`${formatInt(data.previous.customers, locale)} en période préc.`}
          />
          <AKpiCard
            label="Produits commandés"
            value={formatInt(data.kpis.products, locale)}
            delta={
              data.catalogue.coverage != null
                ? `${formatPct(data.catalogue.coverage, locale)} du catalogue`
                : undefined
            }
          />
          <AKpiCard
            label="Lignes par commande"
            value={formatQty(data.kpis.avgLinesPerOrder, locale)}
            delta={`${formatInt(data.kpis.lines, locale)} lignes`}
          />
          <AKpiCard
            label="Annulations"
            value={formatInt(data.kpis.cancelled, locale)}
            delta={
              data.kpis.cancelRate != null
                ? `${formatPct(data.kpis.cancelRate, locale)} des prises`
                : undefined
            }
            deltaTone={
              data.kpis.cancelRate == null
                ? "neutral"
                : data.kpis.cancelRate <= 5
                  ? "success"
                  : data.kpis.cancelRate <= 15
                    ? "warning"
                    : "danger"
            }
          />
        </div>

        {data.kpis.orders > 0 ? (
          <div className="mt-5 space-y-5">
            <div>
              <p className="mb-2 text-[11px] font-medium text-a-fg-muted">
                Volume de commandes — ligne pointillée = moyenne de la période
                précédente
              </p>
              <TrendChart
                points={trendPoints}
                formatValue={(value) => formatInt(value, locale)}
                ariaLabel="Courbe du nombre de commandes prises par période"
                height={200}
                zones={analysis.zones}
                reference={
                  data.previous.orders > 0
                    ? {
                        value: referenceValue,
                        label: "Moy. préc.",
                        tone: "warning",
                      }
                    : undefined
                }
              />
            </div>
            <div>
              <p className="mb-2 text-[11px] font-medium text-a-fg-muted">
                Montant par période — vert au-dessus du seuil, orange dans la
                bande, rouge en dessous
              </p>
              <ColumnChart
                points={columns}
                formatValue={(value) => formatMoney(value, locale)}
                ariaLabel="Montant des commandes par période avec seuils"
                height={150}
                emptyLabel="Aucun montant sur la période."
              />
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <AEmptyState
              title="Aucune commande confirmée sur la période"
              description="Confirmez une commande pour alimenter les prises de commandes."
            />
          </div>
        )}
      </AnalyticsSection>

      <PanelEnrichment
        subject="les commandes confirmées"
        points={orderPoints}
        format={(value) => formatInt(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        previousTotal={data.previous.orders}
        alerts={[
          ...data.thresholds
            .filter((row) => row.status !== "within")
            .map(
              (row) =>
                `${THRESHOLD_LABELS[row.key]} : ${statusLabel(row.status).toLowerCase()} (${deltaText(row.deltaPct, locale)} vs période précédente).`,
            ),
          data.kpis.cancelRate != null && data.kpis.cancelRate > 5
            ? `Taux d'annulation de ${formatPct(data.kpis.cancelRate, locale)} sur la période.`
            : null,
        ]}
        notes={[
          data.peak.hour != null && peakWeekday
            ? `Créneau le plus actif : ${peakWeekday} ${data.peak.hour}h (${formatInt(data.peak.heatCount, locale)} commande(s)).`
            : null,
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <ComparativeKpiGrid
          title="Commandes — actuel vs précédent"
          items={[
            {
              label: "Commandes",
              current: data.kpis.orders,
              reference: data.previous.orders,
              format: (value) => formatInt(value, locale),
            },
            {
              label: "Montant",
              current: data.kpis.amountTnd,
              reference: data.previous.amountTnd,
              format: (value) => formatMoney(value, locale),
            },
            {
              label: "Quantité",
              current: data.kpis.qty,
              reference: data.previous.qty,
              format: (value) => formatQty(value, locale),
            },
            {
              label: "Panier moyen",
              current: data.kpis.avgBasketTnd,
              reference: data.previous.avgBasketTnd,
              format: (value) => formatMoney(value, locale),
            },
            {
              label: "Clients actifs",
              current: data.kpis.customers,
              reference: data.previous.customers,
              format: (value) => formatInt(value, locale),
            },
          ]}
        />
        <RadarCard
          title="Radar des commandes"
          description="Comparaison normalisée période actuelle / période précédente."
          axes={[
            { label: "Commandes" },
            { label: "Montant" },
            { label: "Quantité" },
            { label: "Panier moyen" },
            { label: "Clients" },
          ]}
          series={[
            {
              id: "current",
              label: "Période actuelle",
              values: [
                data.kpis.orders,
                data.kpis.amountTnd,
                data.kpis.qty,
                data.kpis.avgBasketTnd,
                data.kpis.customers,
              ],
            },
            {
              id: "previous",
              label: "Période précédente",
              values: [
                data.previous.orders,
                data.previous.amountTnd,
                data.previous.qty,
                data.previous.avgBasketTnd,
                data.previous.customers,
              ],
            },
          ]}
          ariaLabel="Profil des commandes : période actuelle comparée à la période précédente"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection
          title="Roues de performance"
          description="Chaque roue a ses seuils : vert favorable, orange à surveiller, rouge défavorable."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <GaugeTile
              title="Atteinte vs période préc."
              hint={`${formatMoney(data.previous.amountTnd, locale)} sur la période précédente`}
              value={attainment == null ? null : Math.min(100, attainment)}
              display={attainment == null ? "—" : formatPct(attainment, locale)}
              tone={gaugeTone(attainment, 100, 80)}
              ariaLabel="Atteinte du montant de la période précédente"
            />
            <GaugeTile
              title="Conversion devis"
              hint={`${formatInt(data.quotes.converted, locale)} / ${formatInt(data.quotes.total, locale)} devis convertis`}
              value={data.quotes.conversionRate}
              display={formatPct(data.quotes.conversionRate, locale)}
              tone={gaugeTone(data.quotes.conversionRate, 60, 30)}
              ariaLabel="Taux de conversion des devis en commandes"
            />
            <GaugeTile
              title="Couverture catalogue"
              hint={`${formatInt(data.catalogue.orderedProducts, locale)} / ${formatInt(data.catalogue.activeProducts, locale)} produits actifs`}
              value={data.catalogue.coverage}
              display={formatPct(data.catalogue.coverage, locale)}
              tone={gaugeTone(data.catalogue.coverage, 70, 40)}
              ariaLabel="Part du catalogue commandée sur la période"
            />
            <GaugeTile
              title="Taux d'annulation"
              hint={`${formatInt(data.kpis.cancelled, locale)} commande(s) annulée(s)`}
              value={data.kpis.cancelRate}
              display={formatPct(data.kpis.cancelRate, locale)}
              tone={gaugeTone(data.kpis.cancelRate, 5, 15, true)}
              ariaLabel="Taux d'annulation des commandes"
            />
          </div>
        </AnalyticsSection>

        <AnalyticsSection
          title="Seuils & pics"
          description={`Bande neutre ±${data.bandPct} % — au-delà, la variation est positive ou négative.`}
        >
          <ul className="space-y-2">
            {data.thresholds.map((row) => {
              const tone = statusTone(row.status);
              return (
                <li
                  key={row.key}
                  className="flex items-center justify-between gap-3 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[length:var(--a-text-xs)] font-medium text-a-fg">
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 rounded-full ${TONE_DOT[tone]}`}
                      />
                      {THRESHOLD_LABELS[row.key]}
                    </p>
                    <p className="text-[10px] text-a-fg-subtle">
                      {thresholdValue(row.key, row.current, locale)} · préc.{" "}
                      {thresholdValue(row.key, row.previous, locale)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className={`a-mono a-tabular text-[length:var(--a-text-sm)] font-semibold ${TONE_TEXT[tone]}`}
                    >
                      {deltaText(row.deltaPct, locale)}
                    </p>
                    <p className="text-[10px] text-a-fg-subtle">
                      {statusLabel(row.status)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <div className="rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 p-3">
              <p className="text-[10px] uppercase tracking-wide text-a-fg-subtle">
                Pic commandes
              </p>
              <p className="mt-1 text-[length:var(--a-text-sm)] font-medium text-a-fg">
                {data.peak.bucket
                  ? formatBucket(data.peak.bucket, granularity, locale)
                  : "—"}
              </p>
              <p className="text-[10px] text-a-fg-muted">
                {formatInt(data.peak.orders, locale)} commandes ·{" "}
                {formatMoney(data.peak.amountTnd, locale)}
              </p>
            </div>
            <div className="rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 p-3">
              <p className="text-[10px] uppercase tracking-wide text-a-fg-subtle">
                Pic horaire
              </p>
              <p className="mt-1 text-[length:var(--a-text-sm)] font-medium text-a-fg">
                {peakWeekday && data.peak.hour != null
                  ? `${peakWeekday} ${data.peak.hour}h`
                  : "—"}
              </p>
              <p className="text-[10px] text-a-fg-muted">
                {formatInt(data.peak.heatCount, locale)} commande(s) sur ce
                créneau
              </p>
            </div>
            <div className="rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 p-3">
              <p className="text-[10px] uppercase tracking-wide text-a-fg-subtle">
                Devis émis
              </p>
              <p className="mt-1 text-[length:var(--a-text-sm)] font-medium text-a-fg">
                {formatInt(data.quotes.total, locale)}
              </p>
              <p className="text-[10px] text-a-fg-muted">
                {formatInt(data.quotes.accepted, locale)} acceptés ·{" "}
                {formatInt(data.quotes.converted, locale)} convertis
              </p>
            </div>
            <div className="rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 p-3">
              <p className="text-[10px] uppercase tracking-wide text-a-fg-subtle">
                Panier moyen
              </p>
              <p className="mt-1 text-[length:var(--a-text-sm)] font-medium text-a-fg">
                {formatMoney(data.kpis.avgBasketTnd, locale)}
              </p>
              <p className="text-[10px] text-a-fg-muted">
                Préc. {formatMoney(data.previous.avgBasketTnd, locale)}
              </p>
            </div>
          </div>
        </AnalyticsSection>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection
          title="Par produit"
          description="Classement par montant pris sur la période."
        >
          <BarList
            ariaLabel="Montant des commandes par produit"
            items={data.byProduct.map((row) => ({
              label: row.name ?? row.sku ?? "Produit",
              value: row.amountTnd,
              hint: `${formatQty(row.qty, locale)} · ${formatPct(row.share, locale)} du total`,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            emptyLabel="Aucun produit commandé sur la période."
          />
          <div className="mt-4 border-t border-a-border-subtle pt-4">
            <DonutChart
              ariaLabel="Répartition du montant par produit"
              items={data.byProduct.slice(0, 5).map((row) => ({
                label: row.name ?? row.sku ?? "Produit",
                value: row.amountTnd,
              }))}
              formatValue={(value) => formatMoney(value, locale)}
              centerLabel="Top 5"
              emptyLabel="Aucun produit commandé sur la période."
            />
          </div>
        </AnalyticsSection>

        <AnalyticsSection
          title="Par client"
          description="Sélectionnez un client puis un produit dans les filtres pour restreindre les prises."
        >
          <BarList
            ariaLabel="Montant des commandes par client"
            items={data.byCustomer.map((row) => ({
              label: row.name ?? row.code ?? "Client",
              value: row.amountTnd,
              hint: `${formatInt(row.orders, locale)} commandes · ${formatPct(row.share, locale)}`,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            emptyLabel="Aucun client sur la période."
          />
          <div className="mt-4 border-t border-a-border-subtle pt-4">
            <ASoftTable>
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>Client</ASoftTh>
                  <ASoftTh className="text-right">Cmd</ASoftTh>
                  <ASoftTh className="text-right">Montant</ASoftTh>
                  <ASoftTh className="text-right">Panier</ASoftTh>
                  <ASoftTh className="text-right">Part</ASoftTh>
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {data.byCustomer.slice(0, 8).map((row) => (
                  <ASoftTr key={row.customerId}>
                    <ASoftTd>{row.name ?? row.code ?? "—"}</ASoftTd>
                    <ASoftTd className="a-mono a-tabular text-right">
                      {formatInt(row.orders, locale)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular text-right">
                      {formatMoney(row.amountTnd, locale)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular text-right">
                      {formatMoney(row.avgBasketTnd, locale)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular text-right">
                      {formatPct(row.share, locale)}
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          </div>
        </AnalyticsSection>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <AnalyticsSection
          title="Jour de la semaine"
          description="Répartition des prises — vert au-dessus de la moyenne, rouge sous la moitié."
        >
          <ColumnChart
            points={weekdayPoints}
            formatValue={(value) => formatInt(value, locale)}
            ariaLabel="Commandes prises par jour de la semaine"
            height={150}
            emptyLabel="Aucune commande sur la période."
          />
        </AnalyticsSection>
        <AnalyticsSection
          title="Créneaux de prise de commande"
          description="Jour de semaine × heure de confirmation."
        >
          <HeatmapChart
            cells={data.heatmap}
            weekdayLabels={WEEKDAY_LABELS}
            ariaLabel="Carte des créneaux de prise de commande"
          />
        </AnalyticsSection>
      </div>
    </div>
  );
}

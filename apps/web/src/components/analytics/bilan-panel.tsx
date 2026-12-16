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
  DonutChart,
  MultiTrendChart,
  TrendChart,
} from "@/components/analytics/charts";
import { AnalyticsSection } from "@/components/analytics/analytics-visibility";
import {
  CircularKpiRow,
  ComparativeKpiGrid,
  PanelEnrichment,
  RadarCard,
} from "@/components/analytics/insight-enrichment";
import { analyzeSeries } from "@/lib/analytics-insight";
import type {
  AnalyticsGranularity,
  AnalyticsLoadState,
  BilanStats,
} from "@/lib/analytics";
import {
  deltaLabel,
  deltaTone,
  downloadCsv,
  formatBucket,
  formatInt,
  formatMoney,
  formatPct,
  formatQty,
} from "@/lib/analytics-format";

export type BilanPreset = "week" | "month" | "year";

export const BILAN_PRESETS: { id: BilanPreset; label: string; hint: string }[] =
  [
    { id: "week", label: "Semaine", hint: "7 derniers jours, par jour" },
    { id: "month", label: "Mois", hint: "30 derniers jours, par semaine" },
    { id: "year", label: "Année", hint: "12 derniers mois, par mois" },
  ];

const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  PURCHASES: "Achats fournisseurs",
  SUPPLIER: "Fournisseurs",
  SALARY: "Salaires",
  EXPENSE: "Charges & frais",
  ADVANCE: "Avances",
};

export function BilanPanel({
  state,
  previous,
  granularity,
  locale,
  preset,
  onPreset,
  onRetry,
}: {
  state: AnalyticsLoadState<BilanStats>;
  previous: BilanStats | null;
  granularity: AnalyticsGranularity;
  locale: string;
  preset: BilanPreset;
  onPreset: (preset: BilanPreset) => void;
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
        title="Modules Ventes / Finance inactifs"
        description="Activez Ventes ou Finance pour produire le bilan de la période."
      />
    );
  }

  const kpis = data.kpis;
  const seriesPoints = data.series.map((row) => ({
    bucket: row.bucket,
    value: row.resultNet,
  }));
  const analysis = analyzeSeries(seriesPoints);
  const bucketLabel = (bucket: string) =>
    formatBucket(bucket, granularity, locale);
  const expenseRatio =
    kpis.revenueBrutTtc > 0
      ? (kpis.expensesBrutTtc / kpis.revenueBrutTtc) * 100
      : null;
  const netMargin =
    kpis.revenueNetHt > 0 ? (kpis.resultNet / kpis.revenueNetHt) * 100 : null;
  const tvaWeight =
    kpis.revenueBrutTtc > 0
      ? (kpis.revenueTva / kpis.revenueBrutTtc) * 100
      : null;
  const exportCsv = () => {
    downloadCsv(`bilan-${data.range.from}-${data.range.to}.csv`, [
      [
        "Période",
        "Revenus brut TTC",
        "Revenus net HT",
        "TVA collectée",
        "Dépenses brut TTC",
        "Dépenses net HT",
        "TVA déductible",
        "Résultat brut",
        "Résultat net",
      ],
      ...data.series.map((row) => [
        row.bucket,
        row.revenueBrutTtc,
        row.revenueNetHt,
        row.revenueTva,
        row.expensesBrutTtc,
        row.expensesNetHt,
        row.expensesTva,
        row.resultBrut,
        row.resultNet,
      ]),
      ["Catégorie de dépense", "Montant TTC", "Pièces"],
      ...data.byExpenseCategory.map((row) => [
        EXPENSE_CATEGORY_LABELS[row.category] ?? row.category,
        row.amountTnd,
        row.count,
      ]),
      ["Famille d'achat", "Montant HT", "Quantité", "Lignes"],
      ...data.byFamily.map((row) => [
        row.typeLabel ?? row.typeKey,
        row.amountTnd,
        row.qty,
        row.lines,
      ]),
      ["Fournisseur", "Montant", "Factures"],
      ...data.bySupplier.map((row) => [
        row.name ?? "Fournisseur",
        row.amountTnd,
        row.count,
      ]),
    ]);
  };

  const tvaSeries = [
    {
      id: "collected",
      label: "TVA collectée",
      tone: "accent" as const,
      values: data.series.map((row) => row.revenueTva),
    },
    {
      id: "deductible",
      label: "TVA déductible",
      tone: "success" as const,
      values: data.series.map((row) => row.expensesTva),
    },
    {
      id: "balance",
      label: "Solde",
      tone: "warning" as const,
      values: data.series.map((row) => row.revenueTva - row.expensesTva),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {BILAN_PRESETS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={preset === entry.id}
            title={entry.hint}
            onClick={() => onPreset(entry.id)}
            className={`rounded-full border px-3 py-1 text-[length:var(--a-text-xs)] transition ${
              preset === entry.id
                ? "border-a-border-strong bg-a-surface-3 text-a-fg"
                : "border-a-border-subtle text-a-fg-muted"
            }`}
          >
            {entry.label}
          </button>
        ))}
        <AButton
          type="button"
          size="sm"
          variant="outline"
          onClick={exportCsv}
          className="ml-auto"
        >
          Exporter le bilan
        </AButton>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <AKpiCard
          label="Revenus brut TTC"
          value={formatMoney(kpis.revenueBrutTtc, locale)}
          delta={
            previous
              ? deltaLabel(
                  kpis.revenueBrutTtc,
                  previous.kpis.revenueBrutTtc,
                  locale,
                )
              : `${formatInt(kpis.invoices, locale)} factures`
          }
          deltaTone={
            previous
              ? deltaTone(kpis.revenueBrutTtc, previous.kpis.revenueBrutTtc)
              : "neutral"
          }
        />
        <AKpiCard
          label="Revenus net HT"
          value={formatMoney(kpis.revenueNetHt, locale)}
          delta={`TVA ${formatMoney(kpis.revenueTva, locale)}`}
        />
        <AKpiCard
          label="Dépenses brut TTC"
          value={formatMoney(kpis.expensesBrutTtc, locale)}
          delta={
            previous
              ? deltaLabel(
                  kpis.expensesBrutTtc,
                  previous.kpis.expensesBrutTtc,
                  locale,
                )
              : `${formatInt(kpis.expenseDocs, locale)} pièces`
          }
          deltaTone={
            previous
              ? deltaTone(kpis.expensesBrutTtc, previous.kpis.expensesBrutTtc)
              : "neutral"
          }
        />
        <AKpiCard
          label="Dépenses net HT"
          value={formatMoney(kpis.expensesNetHt, locale)}
          delta={`TVA déductible ${formatMoney(kpis.expensesTva, locale)}`}
        />
        <AKpiCard
          label="Résultat net"
          value={formatMoney(kpis.resultNet, locale)}
          delta={
            kpis.marginPct != null
              ? `Marge ${kpis.marginPct} %`
              : previous
                ? deltaLabel(kpis.resultNet, previous.kpis.resultNet, locale)
                : undefined
          }
          deltaTone={kpis.resultNet >= 0 ? "success" : "danger"}
        />
        <AKpiCard
          label="Résultat brut (TTC)"
          value={formatMoney(kpis.resultBrut, locale)}
          delta={`Solde TVA ${formatMoney(data.tva.balance, locale)}`}
          deltaTone={data.tva.balance >= 0 ? "warning" : "success"}
        />
      </div>

      <AnalyticsSection
        title="Résultat net — dents de scie"
        description="Chaque pointe et chaque creux ressort nettement (segments droits). Survolez un point pour le détail complet de la période."
      >
        <TrendChart
          points={data.series.map((row) => ({
            label: formatBucket(row.bucket, granularity, locale),
            value: row.resultNet,
          }))}
          formatValue={(value) => formatMoney(value, locale)}
          ariaLabel="Résultat net par période"
          height={240}
          sawtooth
          zones={analysis.zones}
          detail={(index) => {
            const row = data.series[index];
            if (!row) return [];
            return [
              {
                label: "Revenus brut TTC",
                value: formatMoney(row.revenueBrutTtc, locale),
              },
              {
                label: "Revenus net HT",
                value: formatMoney(row.revenueNetHt, locale),
              },
              {
                label: "TVA collectée",
                value: formatMoney(row.revenueTva, locale),
              },
              {
                label: "Dépenses brut TTC",
                value: formatMoney(row.expensesBrutTtc, locale),
              },
              {
                label: "Dépenses net HT",
                value: formatMoney(row.expensesNetHt, locale),
              },
              {
                label: "TVA déductible",
                value: formatMoney(row.expensesTva, locale),
              },
              {
                label: "Résultat brut",
                value: formatMoney(row.resultBrut, locale),
              },
              {
                label: "Résultat net",
                value: formatMoney(row.resultNet, locale),
              },
            ];
          }}
        />
      </AnalyticsSection>

      <PanelEnrichment
        subject="le résultat net"
        points={seriesPoints}
        format={(value) => formatMoney(value, locale)}
        bucketLabel={bucketLabel}
        granularity={granularity}
        analysis={analysis}
        previousTotal={previous?.kpis.resultNet ?? null}
        stats={[
          {
            label: "Marge nette",
            value: formatPct(kpis.marginPct, locale),
            hint: "résultat net / revenus HT",
            tone:
              kpis.marginPct == null
                ? "neutral"
                : kpis.marginPct > 0
                  ? "success"
                  : "danger",
          },
          {
            label: "Poids des dépenses",
            value: formatPct(expenseRatio, locale),
            hint: "dépenses / revenus bruts",
            tone:
              expenseRatio == null
                ? "neutral"
                : expenseRatio > 100
                  ? "danger"
                  : "neutral",
          },
        ]}
        alerts={[
          data.tva.balance > 0
            ? `TVA à payer sur la période : ${formatMoney(data.tva.balance, locale)}.`
            : null,
          kpis.resultNet < 0
            ? "Résultat net négatif sur la période."
            : null,
        ]}
        notes={[data.note]}
      />

      {previous ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <ComparativeKpiGrid
            title="Bilan — actuel vs précédent"
            items={[
              {
                label: "Revenus bruts TTC",
                current: kpis.revenueBrutTtc,
                reference: previous.kpis.revenueBrutTtc,
                format: (value) => formatMoney(value, locale),
              },
              {
                label: "Revenus nets HT",
                current: kpis.revenueNetHt,
                reference: previous.kpis.revenueNetHt,
                format: (value) => formatMoney(value, locale),
              },
              {
                label: "Dépenses brutes TTC",
                current: kpis.expensesBrutTtc,
                reference: previous.kpis.expensesBrutTtc,
                format: (value) => formatMoney(value, locale),
                invert: true,
              },
              {
                label: "Dépenses nettes HT",
                current: kpis.expensesNetHt,
                reference: previous.kpis.expensesNetHt,
                format: (value) => formatMoney(value, locale),
                invert: true,
              },
              {
                label: "Résultat brut",
                current: kpis.resultBrut,
                reference: previous.kpis.resultBrut,
                format: (value) => formatMoney(value, locale),
              },
              {
                label: "Résultat net",
                current: kpis.resultNet,
                reference: previous.kpis.resultNet,
                format: (value) => formatMoney(value, locale),
              },
            ]}
          />
          <RadarCard
            title="Radar du bilan"
            description="Profil période actuelle / période précédente (une échelle par axe)."
            axes={[
              { label: "Revenus" },
              { label: "Dépenses" },
              { label: "TVA collectée" },
              { label: "TVA déductible" },
              { label: "Résultat brut" },
              { label: "Résultat net" },
            ]}
            series={[
              {
                id: "current",
                label: "Période actuelle",
                tone: "accent",
                values: [
                  kpis.revenueBrutTtc,
                  kpis.expensesBrutTtc,
                  data.tva.collected,
                  data.tva.deductible,
                  kpis.resultBrut,
                  kpis.resultNet,
                ],
              },
              {
                id: "previous",
                label: "Période précédente",
                tone: "warning",
                values: [
                  previous.kpis.revenueBrutTtc,
                  previous.kpis.expensesBrutTtc,
                  previous.tva.collected,
                  previous.tva.deductible,
                  previous.kpis.resultBrut,
                  previous.kpis.resultNet,
                ],
              },
            ]}
            ariaLabel="Profil du bilan : période actuelle comparée à la période précédente"
          />
        </div>
      ) : null}

      <CircularKpiRow
        title="Bilan — ratios clés"
        description="Marge nette, poids des dépenses et de la TVA dans les revenus."
        items={[
          {
            label: "Marge nette",
            display: formatPct(netMargin, locale),
            value: netMargin,
            hint: "résultat net / revenus nets HT",
            tone:
              netMargin == null
                ? "accent"
                : netMargin >= 10
                  ? "success"
                  : netMargin >= 0
                    ? "warning"
                    : "danger",
            ariaLabel: "Marge nette du bilan",
          },
          {
            label: "Dépenses / revenus",
            display: formatPct(expenseRatio, locale),
            value: expenseRatio,
            hint: "dépenses brutes / revenus bruts",
            tone:
              expenseRatio == null
                ? "accent"
                : expenseRatio <= 80
                  ? "success"
                  : expenseRatio <= 100
                    ? "warning"
                    : "danger",
            ariaLabel: "Poids des dépenses dans les revenus bruts",
          },
          {
            label: "TVA / revenus",
            display: formatPct(tvaWeight, locale),
            value: tvaWeight,
            hint: "TVA collectée / revenus bruts",
            tone: "accent",
            ariaLabel: "Poids de la TVA collectée dans les revenus bruts",
          },
          {
            label: "Solde TVA",
            display: formatMoney(data.tva.balance, locale),
            value: null,
            hint: data.tva.balance >= 0 ? "à payer" : "crédit de TVA",
            tone: data.tva.balance >= 0 ? "warning" : "success",
            ariaLabel: "Solde de TVA de la période",
          },
          {
            label: "Résultat net",
            display: formatMoney(kpis.resultNet, locale),
            value: null,
            hint: `${formatInt(kpis.invoices, locale)} factures`,
            tone: kpis.resultNet >= 0 ? "success" : "danger",
            ariaLabel: "Résultat net de la période",
          },
        ]}
      />

      <AnalyticsSection
        title="Évolution de la TVA"
        description="TVA collectée sur les factures émises, déductible sur les factures fournisseurs, et solde de la période."
        action={
          <p className="text-[11px] text-a-fg-muted">
            Solde {formatMoney(data.tva.balance, locale)}
          </p>
        }
      >
        <MultiTrendChart
          labels={data.series.map((row) =>
            formatBucket(row.bucket, granularity, locale),
          )}
          series={tvaSeries}
          formatValue={(value) => formatMoney(value, locale)}
          ariaLabel="Évolution de la TVA collectée, déductible et du solde"
          height={220}
        />
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <AKpiCard
            label="TVA collectée"
            value={formatMoney(data.tva.collected, locale)}
          />
          <AKpiCard
            label="TVA déductible"
            value={formatMoney(data.tva.deductible, locale)}
          />
          <AKpiCard
            label="Solde TVA"
            value={formatMoney(data.tva.balance, locale)}
            deltaTone={data.tva.balance >= 0 ? "warning" : "success"}
            delta={
              data.tva.balance >= 0 ? "À payer" : "Crédit de TVA"
            }
          />
        </div>
      </AnalyticsSection>

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection
          title="Dépenses par catégorie"
          description="Factures fournisseurs et charges payées hors facture (salaires, frais, avances)."
        >
          <DonutChart
            items={data.byExpenseCategory.map((row) => ({
              label:
                EXPENSE_CATEGORY_LABELS[row.category] ?? row.category,
              value: row.amountTnd,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Répartition des dépenses par catégorie"
            centerLabel={formatMoney(data.kpis.expensesBrutTtc, locale)}
            emptyLabel="Aucune dépense sur la période."
          />
        </AnalyticsSection>
        <AnalyticsSection
          title="Achats par famille de produits"
          description="Commandes fournisseurs de la période, par famille du catalogue."
        >
          <DonutChart
            items={data.byFamily.map((row) => ({
              label: row.typeLabel ?? row.typeKey,
              value: row.amountTnd,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Répartition des achats par famille de produits"
            centerLabel={`${formatInt(data.byFamily.length, locale)} familles`}
            emptyLabel="Aucun achat fournisseur sur la période."
          />
        </AnalyticsSection>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsSection
          title="Top fournisseurs"
          description="Factures fournisseurs postées sur la période."
        >
          <BarList
            items={data.bySupplier.map((row) => ({
              label: row.name ?? "Fournisseur",
              value: row.amountTnd,
              hint: `${formatInt(row.count, locale)} factures`,
            }))}
            formatValue={(value) => formatMoney(value, locale)}
            ariaLabel="Montant des achats par fournisseur"
            emptyLabel="Aucune facture fournisseur sur la période."
          />
        </AnalyticsSection>
        <AnalyticsSection
          title="Détail des achats par famille"
          description="Montants, quantités commandées et nombre de lignes."
        >
          <ASoftTable>
            <ASoftThead>
              <ASoftTr>
                <ASoftTh>Famille</ASoftTh>
                <ASoftTh className="text-right">Montant HT</ASoftTh>
                <ASoftTh className="text-right">Quantité</ASoftTh>
                <ASoftTh className="text-right">Lignes</ASoftTh>
              </ASoftTr>
            </ASoftThead>
            <tbody>
              {data.byFamily.map((row) => (
                <ASoftTr key={row.typeKey}>
                  <ASoftTd>{row.typeLabel ?? row.typeKey}</ASoftTd>
                  <ASoftTd className="a-mono a-tabular text-right">
                    {formatMoney(row.amountTnd, locale)}
                  </ASoftTd>
                  <ASoftTd className="a-mono a-tabular text-right">
                    {formatQty(row.qty, locale)}
                  </ASoftTd>
                  <ASoftTd className="a-mono a-tabular text-right">
                    {formatInt(row.lines, locale)}
                  </ASoftTd>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
          {data.byFamily.length === 0 ? (
            <AEmptyState
              title="Aucun achat fournisseur"
              description="Créez un bon de commande fournisseur pour alimenter ce détail."
            />
          ) : null}
        </AnalyticsSection>
      </div>

      <p className="text-[11px] text-a-fg-subtle">{data.note}</p>
    </div>
  );
}

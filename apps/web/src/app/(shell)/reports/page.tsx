"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AButton,
  APageBody,
  AScreenHeader,
} from "@/components/a";
import { BilanPanel, type BilanPreset } from "@/components/analytics/bilan-panel";
import {
  fetchBilanStats,
  type AnalyticsGranularity,
  type AnalyticsLoadState,
  type BilanStats,
} from "@/lib/analytics";
import { useHydratedLocale } from "@/stores/locale-store";

const DAY_MS = 86_400_000;

const PERIODS = [
  { id: "7", label: "7 jours" },
  { id: "30", label: "30 jours" },
  { id: "90", label: "90 jours" },
  { id: "365", label: "12 mois" },
];

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

type FetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

export default function ReportsPage() {
  const router = useRouter();
  const locale = useHydratedLocale();
  const [period, setPeriod] = useState("30");
  const [granularity, setGranularity] =
    useState<AnalyticsGranularity>("week");
  const [refreshKey, setRefreshKey] = useState(0);
  const [state, setState] = useState<AnalyticsLoadState<BilanStats>>({
    kind: "loading",
  });

  const range = (() => {
    const days = Number(period);
    const to = new Date();
    const from = new Date(to.getTime() - (days - 1) * DAY_MS);
    return { from: isoDay(from), to: isoDay(to) };
  })();

  useEffect(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    void fetchBilanStats({
      from: isoDay(new Date(Date.now() - (Number(period) - 1) * DAY_MS)),
      to: isoDay(new Date()),
      granularity,
    }).then((result: FetchResult<BilanStats>) => {
      if (cancelled) return;
      setState(
        result.ok
          ? { kind: "ok", data: result.data }
          : {
              kind: result.status === 403 ? "forbidden" : "error",
              message: result.message,
            },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [period, granularity, refreshKey]);

  const bilanPreset: BilanPreset =
    period === "7" ? "week" : period === "365" ? "year" : "month";
  const setBilanPreset = (preset: BilanPreset) => {
    if (preset === "week") {
      setPeriod("7");
      setGranularity("day");
    } else if (preset === "month") {
      setPeriod("30");
      setGranularity("week");
    } else {
      setPeriod("365");
      setGranularity("month");
    }
  };

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Rapports"
        title="Bilan de la période"
        description="Revenus et dépenses — brut TTC et net HT, TVA collectée/déductible, achats par famille et par catégorie. Export CSV et impression pour transmission."
        primary={
          <div className="flex flex-wrap items-center gap-2">
            <AButton
              type="button"
              size="sm"
              variant="outline"
              onClick={() => router.push("/analytics")}
            >
              Statistiques détaillées
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="outline"
              onClick={() => window.print()}
            >
              Imprimer
            </AButton>
            <AButton
              type="button"
              size="sm"
              onClick={() => setRefreshKey((key) => key + 1)}
            >
              Actualiser
            </AButton>
          </div>
        }
      />
      <APageBody>
        <div className="space-y-4">
          <div className="a-card rounded-[var(--a-radius-md)] p-[var(--a-space-4)]">
            <div className="flex flex-wrap items-center gap-2">
              {PERIODS.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={period === entry.id}
                  onClick={() => {
                    setPeriod(entry.id);
                    const days = Number(entry.id);
                    setGranularity(
                      days <= 31 ? "day" : days <= 120 ? "week" : "month",
                    );
                  }}
                  className={`rounded-full border px-3 py-1 text-[length:var(--a-text-xs)] transition ${
                    period === entry.id
                      ? "border-a-border-strong bg-a-surface-3 text-a-fg"
                      : "border-a-border-subtle text-a-fg-muted"
                  }`}
                >
                  {entry.label}
                </button>
              ))}
              <p className="ml-auto text-[11px] text-a-fg-subtle">
                Du {range.from} au {range.to}
              </p>
            </div>
          </div>
          <BilanPanel
            state={state}
            previous={null}
            granularity={granularity}
            locale={locale}
            preset={bilanPreset}
            onPreset={setBilanPreset}
            onRetry={() => setRefreshKey((key) => key + 1)}
          />
        </div>
      </APageBody>
    </div>
  );
}

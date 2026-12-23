"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AInput,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import { softPanel } from "@/lib/d294-ui";
import {
  downloadPayrollDeclarationCsv,
  fetchPayrollDeclaration,
  type PayrollDeclaration,
  type PayrollDeclarationKind,
} from "@/lib/hr";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlNumber } from "@/lib/i18n/format";

type KindState =
  | { kind: "loading" }
  | { kind: "ok"; data: PayrollDeclaration }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function currentPeriodYm(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function money(value: number | null | undefined, locale: string): string {
  if (value == null) return "—";
  return formatIntlNumber(value, locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

export function HrPayrollDeclarationsPanel() {
  const locale = useIntlLocale();
  const [periodYm, setPeriodYm] = useState(currentPeriodYm);
  const [cnss, setCnss] = useState<KindState>({ kind: "loading" });
  const [irpp, setIrpp] = useState<KindState>({ kind: "loading" });
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const periodValid = PERIOD_RE.test(periodYm);

  const load = useCallback(async (period: string) => {
    if (!PERIOD_RE.test(period)) return;
    setCnss({ kind: "loading" });
    setIrpp({ kind: "loading" });
    const [c, i] = await Promise.all([
      fetchPayrollDeclaration("CNSS", period),
      fetchPayrollDeclaration("IRPP", period),
    ]);
    setCnss(toKindState(c));
    setIrpp(toKindState(i));
  }, []);

  useEffect(() => {
    void load(periodYm);
  }, [periodYm, load]);

  async function onDownload(kind: PayrollDeclarationKind) {
    setDownloadError(null);
    const res = await downloadPayrollDeclarationCsv(kind, periodYm);
    if (!res.ok) setDownloadError(res.message);
  }

  return (
    <div className="space-y-4">
      <section className={softPanel} aria-labelledby="hr-declarations-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="hr-declarations-title"
              className="text-[length:var(--a-text-md)] font-medium text-a-fg"
            >
              Déclarations périodiques
            </h2>
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              États de contrôle CNSS et IRPP dérivés des bulletins persistés.
              Ce sont des exports internes, pas la transmission officielle TEJ.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
              Période
              <AInput
                type="month"
                value={periodYm}
                onChange={(e) => {
                  const next = e.target.value;
                  setPeriodYm(PERIOD_RE.test(next) ? next : next.slice(0, 7));
                }}
                className="w-40"
                aria-label="Période des déclarations"
              />
            </label>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={!periodValid}
              onClick={() => void load(periodYm)}
            >
              Actualiser
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="outline"
              disabled={cnss.kind !== "ok" || cnss.data.lines.length === 0}
              onClick={() => void onDownload("CNSS")}
            >
              CSV CNSS
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="outline"
              disabled={irpp.kind !== "ok" || irpp.data.lines.length === 0}
              onClick={() => void onDownload("IRPP")}
            >
              CSV IRPP
            </AButton>
          </div>
        </div>
        {downloadError ? (
          <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {downloadError}
          </p>
        ) : null}
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <DeclarationSection
          title="CNSS mensuelle"
          state={cnss}
          onRetry={() => void load(periodYm)}
          columns={["Salarié", "Base", "Salarié", "Employeur", "Total"]}
          renderRow={(line) => (
            <>
              <ASoftTd>{line.employeeName}</ASoftTd>
              <ASoftTd className="a-mono a-tabular">{money(line.wageBase, locale)}</ASoftTd>
              <ASoftTd className="a-mono a-tabular">
                {money(line.cnssEmployee, locale)}
              </ASoftTd>
              <ASoftTd className="a-mono a-tabular">
                {money(line.cnssEmployer, locale)}
              </ASoftTd>
              <ASoftTd className="a-mono a-tabular">
                {money(line.cnssEmployee + line.cnssEmployer, locale)}
              </ASoftTd>
            </>
          )}
          renderTotal={(data) => (
            <>
              <ASoftTd />
              <ASoftTd className="font-medium">
                Total — {data.totals.count} bulletins
              </ASoftTd>
              <ASoftTd className="a-mono a-tabular font-medium">
                {money(data.totals.wageBase, locale)}
              </ASoftTd>
              <ASoftTd className="a-mono a-tabular font-medium">
                {money(data.totals.cnssEmployee, locale)}
              </ASoftTd>
              <ASoftTd className="a-mono a-tabular font-medium">
                {money(data.totals.cnssEmployer, locale)}
              </ASoftTd>
              <ASoftTd className="a-mono a-tabular font-medium">
                {money(data.totals.cnssEmployee + data.totals.cnssEmployer, locale)}
              </ASoftTd>
            </>
          )}
        />
        <DeclarationSection
          title="IRPP mensuelle"
          state={irpp}
          onRetry={() => void load(periodYm)}
          columns={["Salarié", "Base", "IRPP", "Net à payer"]}
          renderRow={(line) => (
            <>
              <ASoftTd>{line.employeeName}</ASoftTd>
              <ASoftTd className="a-mono a-tabular">{money(line.wageBase, locale)}</ASoftTd>
              <ASoftTd className="a-mono a-tabular">
                {money(line.irppMonthly, locale)}
              </ASoftTd>
              <ASoftTd className="a-mono a-tabular">{money(line.netPaid, locale)}</ASoftTd>
            </>
          )}
          renderTotal={(data) => (
            <>
              <ASoftTd />
              <ASoftTd className="font-medium">
                Total — {data.totals.count} bulletins
              </ASoftTd>
              <ASoftTd className="a-mono a-tabular font-medium">
                {money(data.totals.wageBase, locale)}
              </ASoftTd>
              <ASoftTd className="a-mono a-tabular font-medium">
                {money(data.totals.irppMonthly, locale)}
              </ASoftTd>
              <ASoftTd className="a-mono a-tabular font-medium">
                {money(data.totals.netPaid, locale)}
              </ASoftTd>
            </>
          )}
        />
      </div>
    </div>
  );
}

function toKindState(
  res:
    | { ok: true; data: PayrollDeclaration }
    | { ok: false; status: number; message: string },
): KindState {
  if (res.ok) return { kind: "ok", data: res.data };
  if (res.status === 403) return { kind: "forbidden", message: res.message };
  return { kind: "error", message: res.message };
}

function DeclarationSection({
  title,
  state,
  onRetry,
  columns,
  renderRow,
  renderTotal,
}: {
  title: string;
  state: KindState;
  onRetry: () => void;
  columns: string[];
  renderRow: (line: PayrollDeclaration["lines"][number]) => ReactNode;
  renderTotal: (data: PayrollDeclaration) => React.ReactNode;
}) {
  return (
    <section className={softPanel} aria-label={title}>
      <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
        {title}
      </h3>
      {state.kind === "loading" ? <ASkeleton className="h-32 w-full" /> : null}
      {state.kind === "forbidden" ? (
        <AForbiddenState message={state.message} />
      ) : null}
      {state.kind === "error" ? (
        <AErrorState message={state.message} retryable onRetry={onRetry} />
      ) : null}
      {state.kind === "ok" ? (
        state.data.lines.length === 0 ? (
          <AEmptyState
            title="Aucun bulletin"
            description="Aucun bulletin persisté sur cette période — lancez la campagne de paie."
          />
        ) : (
          <ASoftTable className="min-w-[26rem]">
            <ASoftThead>
              <ASoftTr>
                <ASoftTh>N°</ASoftTh>
                {columns.map((c) => (
                  <ASoftTh key={c}>{c}</ASoftTh>
                ))}
              </ASoftTr>
            </ASoftThead>
            <tbody>
              {state.data.lines.map((line) => (
                <ASoftTr key={line.bulletinId}>
                  <ASoftTd className="a-mono">{line.number}</ASoftTd>
                  {renderRow(line)}
                </ASoftTr>
              ))}
              <ASoftTr>{renderTotal(state.data)}</ASoftTr>
            </tbody>
          </ASoftTable>
        )
      ) : null}
    </section>
  );
}

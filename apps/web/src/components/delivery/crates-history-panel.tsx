"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  ADrawer,
  AEmptyState,
  AErrorState,
  AFilterBar,
  AForbiddenState,
  AInput,
  APageSection,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import {
  CRATE_SHEET_STATUS_LABELS,
  fetchCrateHistory,
  type CrateSheet,
  type CrateSheetStatus,
} from "@/lib/delivery-crates";
import { softFieldLabel } from "@/lib/d294-ui";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: CrateSheet[]; nextCursor: string | null }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

function varianceText(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

export function CratesHistoryPanel() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | CrateSheetStatus>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<CrateSheet | null>(null);

  const load = useCallback(
    async (cursor?: string) => {
      if (!cursor) setState({ kind: "loading" });
      const res = await fetchCrateHistory({
        q,
        status,
        from,
        to,
        limit: 100,
      });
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
        items: res.data.items,
        nextCursor: res.data.nextCursor,
      });
    },
    [q, status, from, to],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const items = useMemo(
    () => (state.kind === "ok" ? state.items : []),
    [state],
  );

  const totals = useMemo(
    () =>
      items.reduce(
        (acc, row) => ({
          smallDeposited: acc.smallDeposited + row.smallDeposited,
          smallLoaded: acc.smallLoaded + row.smallLoaded,
          largeDeposited: acc.largeDeposited + row.largeDeposited,
          largeLoaded: acc.largeLoaded + row.largeLoaded,
          variance: acc.variance + (row.variance.smallDeposited + row.variance.largeDeposited),
        }),
        {
          smallDeposited: 0,
          smallLoaded: 0,
          largeDeposited: 0,
          largeLoaded: 0,
          variance: 0,
        },
      ),
    [items],
  );

  function exportCsv() {
    const rows = [
      [
        "Date",
        "Matricule",
        "Livreur",
        "Tournée",
        "Petit déposées",
        "Petit chargées",
        "Grand déposées",
        "Grand chargées",
        "Écart petit dép.",
        "Écart grand dép.",
        "Statut",
        "Validée le",
      ],
      ...items.map((row) => [
        row.date,
        row.employeeMatricule,
        row.employeeName,
        row.roundLabel ?? "",
        String(row.smallDeposited),
        String(row.smallLoaded),
        String(row.largeDeposited),
        String(row.largeLoaded),
        String(row.variance.smallDeposited),
        String(row.variance.largeDeposited),
        CRATE_SHEET_STATUS_LABELS[row.status],
        row.validatedAt?.slice(0, 16).replace("T", " ") ?? "",
      ]),
    ];
    const csv = rows
      .map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";"),
      )
      .join("\r\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "historique-caisses.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <AFilterBar
        filters={
          <>
            <AInput
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Livreur ou matricule…"
              aria-label="Rechercher une feuille caisses"
            />
            <select
              className="a-select"
              value={status}
              onChange={(e) => setStatus(e.target.value as "" | CrateSheetStatus)}
              aria-label="Filtrer par statut"
            >
              <option value="">Tous les statuts</option>
              <option value="DRAFT">Brouillon</option>
              <option value="VALIDATED">Validée</option>
            </select>
            <label className="flex items-center gap-1">
              <span className={softFieldLabel}>Du</span>
              <input
                type="date"
                className="a-input a-mono"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label className="flex items-center gap-1">
              <span className={softFieldLabel}>au</span>
              <input
                type="date"
                className="a-input a-mono"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
          </>
        }
      />

      <APageSection
        title="Historique des feuilles de quai"
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="text-[length:var(--a-text-sm)] font-medium text-a-fg-muted hover:text-a-fg"
              onClick={() => window.print()}
            >
              Imprimer
            </button>
            <button
              type="button"
              className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline"
              onClick={exportCsv}
              disabled={items.length === 0}
            >
              Exporter CSV
            </button>
          </div>
        }
        bare
      >
        {state.kind === "loading" ? <ASkeleton className="h-40 w-full" /> : null}
        {state.kind === "forbidden" ? <AForbiddenState message={state.message} /> : null}
        {state.kind === "error" ? (
          <AErrorState message={state.message} retryable onRetry={() => void load()} />
        ) : null}
        {state.kind === "ok" && items.length === 0 ? (
          <AEmptyState
            title="Aucune feuille"
            description="Les feuilles de quai validées apparaîtront ici avec leurs écarts."
          />
        ) : null}
        {state.kind === "ok" && items.length > 0 ? (
          <>
            <ASoftTable className="min-w-[900px]">
              <ASoftThead>
                <tr>
                  <ASoftTh>Date</ASoftTh>
                  <ASoftTh>Livreur</ASoftTh>
                  <ASoftTh>Petit (dép./chargé)</ASoftTh>
                  <ASoftTh>Grand (dép./chargé)</ASoftTh>
                  <ASoftTh>Écarts dép.</ASoftTh>
                  <ASoftTh>Statut</ASoftTh>
                  <ASoftTh>Actions</ASoftTh>
                </tr>
              </ASoftThead>
              <tbody>
                {items.map((row) => (
                  <ASoftTr key={row.id}>
                    <ASoftTd className="a-mono a-tabular">{row.date}</ASoftTd>
                    <ASoftTd>
                      <span className="a-mono text-[11px] text-a-fg-muted">
                        {row.employeeMatricule}
                      </span>{" "}
                      {row.employeeName}
                      {row.roundLabel ? (
                        <span className="block text-[11px] text-a-fg-subtle">
                          {row.roundLabel}
                        </span>
                      ) : null}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {row.smallDeposited} / {row.smallLoaded}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {row.largeDeposited} / {row.largeLoaded}
                    </ASoftTd>
                    <ASoftTd>
                      <div className="flex gap-1">
                        <ABadge
                          tone={
                            row.referenceDate === null
                              ? "neutral"
                              : row.variance.smallDeposited === 0
                                ? "success"
                                : "warning"
                          }
                        >
                          P{" "}
                          {row.referenceDate === null
                            ? "—"
                            : varianceText(row.variance.smallDeposited)}
                        </ABadge>
                        <ABadge
                          tone={
                            row.referenceDate === null
                              ? "neutral"
                              : row.variance.largeDeposited === 0
                                ? "success"
                                : "warning"
                          }
                        >
                          G{" "}
                          {row.referenceDate === null
                            ? "—"
                            : varianceText(row.variance.largeDeposited)}
                        </ABadge>
                      </div>
                    </ASoftTd>
                    <ASoftTd>
                      <ABadge tone={row.status === "VALIDATED" ? "success" : "warning"}>
                        {CRATE_SHEET_STATUS_LABELS[row.status]}
                      </ABadge>
                    </ASoftTd>
                    <ASoftTd>
                      <button
                        type="button"
                        className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline"
                        onClick={() => setSelected(row)}
                      >
                        Détail
                      </button>
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-a-fg-muted">
              <span>
                Page : {items.length} feuille(s) · petit {totals.smallDeposited} dép./
                {totals.smallLoaded} chargées · grand {totals.largeDeposited} dép./
                {totals.largeLoaded} chargées · écart cumulé {varianceText(totals.variance)}
              </span>
            </div>
          </>
        ) : null}
      </APageSection>

      <ADrawer
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected ? `Feuille caisses · ${selected.date}` : "Feuille caisses"}
        description={
          selected
            ? `${selected.employeeMatricule} · ${selected.employeeName}`
            : undefined
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-raised px-3 py-2">
                <p className="text-[11px] uppercase tracking-wider text-a-fg-subtle">
                  Petit format
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-lg)]">
                  {selected.smallDeposited} déposées · {selected.smallLoaded} chargées
                </p>
                <p className="text-[11px] text-a-fg-muted">
                  {selected.referenceDate
                    ? `réf. ${selected.referenceDate} : ${selected.smallRefDeposited} dép./${selected.smallRefLoaded} chargées`
                    : "réf. — : pas de feuille J-1"}
                </p>
              </div>
              <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-raised px-3 py-2">
                <p className="text-[11px] uppercase tracking-wider text-a-fg-subtle">
                  Grand format
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-lg)]">
                  {selected.largeDeposited} déposées · {selected.largeLoaded} chargées
                </p>
                <p className="text-[11px] text-a-fg-muted">
                  {selected.referenceDate
                    ? `réf. ${selected.referenceDate} : ${selected.largeRefDeposited} dép./${selected.largeRefLoaded} chargées`
                    : "réf. — : pas de feuille J-1"}
                </p>
              </div>
            </div>

            <div className="space-y-1 text-[length:var(--a-text-sm)]">
              <p>
                <span className="text-a-fg-muted">Tournée :</span>{" "}
                {selected.roundLabel ?? "hors tournée"}
              </p>
              <p>
                <span className="text-a-fg-muted">Statut :</span>{" "}
                {CRATE_SHEET_STATUS_LABELS[selected.status]}
              </p>
              <p>
                <span className="text-a-fg-muted">Validée le :</span>{" "}
                <span className="a-mono">
                  {selected.validatedAt
                    ? selected.validatedAt.slice(0, 16).replace("T", " ")
                    : "—"}
                </span>
              </p>
              {selected.notes ? (
                <p>
                  <span className="text-a-fg-muted">Note :</span> {selected.notes}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {selected.referenceDate === null ? (
                <ABadge tone="neutral">écarts — pas de référence J-1</ABadge>
              ) : (
                <>
                  <ABadge
                    tone={
                      selected.variance.smallDeposited === 0 ? "success" : "warning"
                    }
                  >
                    écart petit {varianceText(selected.variance.smallDeposited)}
                  </ABadge>
                  <ABadge
                    tone={
                      selected.variance.largeDeposited === 0 ? "success" : "warning"
                    }
                  >
                    écart grand {varianceText(selected.variance.largeDeposited)}
                  </ABadge>
                  <ABadge
                    tone={selected.variance.smallLoaded === 0 ? "success" : "info"}
                  >
                    chargement petit {varianceText(selected.variance.smallLoaded)}
                  </ABadge>
                  <ABadge
                    tone={selected.variance.largeLoaded === 0 ? "success" : "info"}
                  >
                    chargement grand {varianceText(selected.variance.largeLoaded)}
                  </ABadge>
                </>
              )}
            </div>

            <div className="flex justify-end">
              <AButton type="button" size="sm" variant="ghost" onClick={() => window.print()}>
                Imprimer cette feuille
              </AButton>
            </div>
          </div>
        ) : null}
      </ADrawer>
    </div>
  );
}

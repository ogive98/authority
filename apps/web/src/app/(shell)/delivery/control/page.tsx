"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  ABadge,
  AButton,
  AErrorState,
  AForbiddenState,
  AInput,
  APageBody,
  AScreenHeader,
  ASkeleton,
} from "@/components/a";
import {
  fetchControlSheet,
  type DeliveryControlSheet,
} from "@/lib/delivery";
import { DocumentActions } from "@/components/document-actions";

type Load =
  | { kind: "loading" }
  | { kind: "ok"; data: DeliveryControlSheet }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

const STATUS_LABELS: Record<string, string> = {
  READY: "Prêt",
  ASSIGNED: "Assigné",
  OUT: "Parti",
  DELIVERED: "Livré",
  FAILED: "Échec",
};

export default function DeliveryControlSheetPage() {
  const [date, setDate] = useState(today());
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async (d: string) => {
    setState({ kind: "loading" });
    const res = await fetchControlSheet(d);
    if (!res.ok) {
      if (res.status === 403) {
        setState({ kind: "forbidden", message: res.message });
        return;
      }
      setState({ kind: "error", message: res.message });
      return;
    }
    setState({ kind: "ok", data: res.data });
  }, []);

  useEffect(() => {
    void load(date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sheet = state.kind === "ok" ? state.data : null;

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        breadcrumb={
          <Link href="/delivery" className="hover:text-a-fg">
            Livraison
          </Link>
        }
        kicker="Contrôle embarquement"
        title="Feuille contrôleur"
        description="Colis prêts à embarquer, par tournée / livreur — à cocher au moment du chargement (D333)."
        primary={
          <div className="flex flex-wrap items-center gap-2">
            <AInput
              type="date"
              aria-label="Date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-40"
            />
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void load(date)}
            >
              Charger
            </AButton>
            <AButton type="button" size="sm" onClick={() => window.print()}>
              Imprimer
            </AButton>
            {state.kind === "ok" ? (
              <DocumentActions
                withPrint={false}
                filename="feuille-controleur"
                rows={state.data.rounds.flatMap((r) =>
                  r.shipments.flatMap((s) =>
                    s.lines.map((l) => ({
                      tournée: `${r.roundDate ?? ""} ${r.driverLabel}`.trim(),
                      livraison: s.number,
                      statut: s.status,
                      commande: s.orderNumber ?? "",
                      client: s.customerName ?? s.customerCode ?? "",
                      sku: l.sku ?? "",
                      produit: l.name ?? "",
                      quantite: l.qty,
                      restante: l.remainingQty,
                      totalLigne: l.lineTotal,
                    })),
                  ),
                )}
                message={{
                  title: `Feuille contrôleur AUTHORITY${state.data.date ? ` — ${state.data.date}` : ""}`,
                  lines: state.data.rounds.flatMap((r) =>
                    r.shipments.map(
                      (s) =>
                        `${r.driverLabel} · ${s.number} · ${s.orderNumber ?? "—"} · ${s.customerName ?? s.customerCode ?? "—"} · ${s.lines.length} colis`,
                    ),
                  ),
                }}
                link={
                  typeof window !== "undefined"
                    ? window.location.href
                    : undefined
                }
              />
            ) : null}
          </div>
        }
      />

      <APageBody>
        {state.kind === "loading" ? (
          <div className="space-y-3">
            <ASkeleton className="h-8 w-64" />
            <ASkeleton className="h-64 w-full" />
          </div>
        ) : null}

        {state.kind === "forbidden" ? (
          <AForbiddenState message={state.message} />
        ) : null}

        {state.kind === "error" ? (
          <AErrorState message={state.message} retryable onRetry={() => void load(date)} />
        ) : null}

        {sheet ? (
          <div className="dlv-control-sheet space-y-6">
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Date : <span className="a-mono">{sheet.date ?? "—"}</span> ·{" "}
              {sheet.rounds.length} tournée(s)
            </p>
            {sheet.rounds.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucun colis prêt pour cette date.
              </p>
            ) : null}
            {sheet.rounds.map((rnd) => (
              <section
                key={rnd.roundId ?? rnd.driverLabel}
                className="rounded-[var(--a-radius-md)] border border-a-line bg-a-surface p-4"
              >
                <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[length:var(--a-text-md)] font-medium">
                    Livreur : {rnd.driverLabel}
                  </h2>
                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {rnd.roundDate?.slice(0, 10) ?? "—"} ·{" "}
                    {rnd.shipments.length} colis
                  </span>
                </header>
                <div className="space-y-4">
                  {rnd.shipments.map((s) => (
                    <div
                      key={s.shipmentId}
                      className="rounded-[var(--a-radius-sm)] border border-a-line/70 p-3"
                    >
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="a-mono text-[length:var(--a-text-sm)] font-medium">
                          {s.number}
                        </span>
                        <ABadge tone="neutral">
                          {STATUS_LABELS[s.status] ?? s.status}
                        </ABadge>
                        <span className="text-[length:var(--a-text-sm)]">
                          {s.customerName ?? s.customerCode ?? "—"}
                        </span>
                        <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {s.orderNumber ?? ""}
                        </span>
                      </div>
                      <table className="w-full text-[length:var(--a-text-sm)]">
                        <thead>
                          <tr className="text-left text-[length:var(--a-text-xs)] text-a-fg-muted">
                            <th className="w-8 py-1 pr-2">
                              <Check
                                className="size-3.5 text-a-fg-muted"
                                aria-hidden
                              />
                              <span className="sr-only">Contrôlé</span>
                            </th>
                            <th className="py-1 pr-2">Réf</th>
                            <th className="py-1 pr-2">Produit</th>
                            <th className="py-1 pr-2 text-right">Qté</th>
                            <th className="py-1 pr-2 text-right">Reste</th>
                            <th className="py-1 text-right">Total ligne</th>
                          </tr>
                        </thead>
                        <tbody>
                          {s.lines.map((l) => (
                            <tr
                              key={l.productId}
                              className="border-t border-a-line/50"
                            >
                              <td className="py-1 pr-2">
                                <input
                                  type="checkbox"
                                  aria-label={`contrôle ${l.name ?? l.sku ?? l.productId}`}
                                />
                              </td>
                              <td className="a-mono py-1 pr-2">
                                {l.sku ?? "—"}
                              </td>
                              <td className="py-1 pr-2">{l.name ?? "—"}</td>
                              <td className="a-mono a-tabular py-1 pr-2 text-right">
                                {l.qty}
                              </td>
                              <td className="a-mono a-tabular py-1 pr-2 text-right">
                                {l.remainingQty}
                              </td>
                              <td className="a-mono a-tabular py-1 text-right">
                                {l.lineTotal}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : null}
      </APageBody>

      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .dlv-control-sheet, .dlv-control-sheet * { visibility: visible !important; }
          .dlv-control-sheet {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
        }
      `}</style>
    </div>
  );
}

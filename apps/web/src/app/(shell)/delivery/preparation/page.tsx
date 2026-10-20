"use client";

import Link from "next/link";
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
  fetchPreparationSheet,
  type SalesPreparationSheet,
} from "@/lib/sales";
import { DocumentActions } from "@/components/document-actions";

type Load =
  | { kind: "loading" }
  | { kind: "ok"; data: SalesPreparationSheet }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function DeliveryPreparationSheetPage() {
  const [date, setDate] = useState(today());
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async (d: string) => {
    setState({ kind: "loading" });
    const res = await fetchPreparationSheet(d);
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
    <>
      <AScreenHeader
        breadcrumb={
          <Link href="/delivery" className="hover:text-a-fg">
            Livraison
          </Link>
        }
        kicker="Préparation"
        title="Feuille préparateur"
        description="Commandes confirmées groupées par livreur → client, avec quantités disponibles au dépôt (D333)."
        primary={
          <div className="flex flex-wrap items-center gap-2">
            <AInput
              type="date"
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
                filename="feuille-preparateur"
                rows={state.data.drivers.flatMap((d) =>
                  d.orders.flatMap((o) =>
                    o.lines.map((l) => ({
                      livreur: d.driverLabel,
                      commande: o.number,
                      client: o.customerName ?? o.customerCode ?? "",
                      sku: l.sku ?? "",
                      produit: l.name ?? "",
                      udm: l.uom ?? "",
                      quantite: l.qty,
                      livree: l.deliveredQty,
                      restante: l.remainingQty,
                      disponible: l.availableQty,
                      totalLigne: l.lineTotal,
                    })),
                  ),
                )}
                message={{
                  title: `Feuille préparateur AUTHORITY${state.data.date ? ` — ${state.data.date}` : ""}`,
                  lines: state.data.drivers.flatMap((d) =>
                    d.orders.map(
                      (o) =>
                        `${d.driverLabel} · ${o.number} · ${o.customerName ?? o.customerCode ?? "—"} · ${o.lines.length} ligne(s)${o.stockShortage ? " · RUPTURE" : ""}`,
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
          <div className="dlv-prep-sheet space-y-6">
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Date : <span className="a-mono">{sheet.date ?? "—"}</span> ·{" "}
              {sheet.drivers.length} livreur(s)
            </p>
            {sheet.drivers.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucune commande confirmée pour cette date.
              </p>
            ) : null}
            {sheet.drivers.map((drv) => {
              const totalQty = drv.orders.reduce(
                (acc, o) => acc + o.lines.length,
                0,
              );
              return (
                <section
                  key={drv.driverId ?? drv.driverLabel}
                  className="rounded-[var(--a-radius-md)] border border-a-line bg-a-surface p-4"
                >
                  <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[length:var(--a-text-md)] font-medium">
                      Livreur : {drv.driverLabel}
                    </h2>
                    <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                      {drv.orders.length} commande(s) · {totalQty} ligne(s)
                    </span>
                  </header>
                  <div className="space-y-4">
                    {drv.orders.map((o) => (
                      <div
                        key={o.orderId}
                        className="rounded-[var(--a-radius-sm)] border border-a-line/70 p-3"
                      >
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <span className="a-mono text-[length:var(--a-text-sm)] font-medium">
                            {o.number}
                          </span>
                          <span className="text-[length:var(--a-text-sm)]">
                            {o.customerName ?? o.customerCode ?? "—"}
                          </span>
                          {o.stockShortage ? (
                            <ABadge tone="warning">Rupture stock</ABadge>
                          ) : null}
                          <span className="ml-auto text-[length:var(--a-text-xs)] text-a-fg-muted">
                            {o.requestedDate?.slice(0, 10) ?? "—"}
                          </span>
                        </div>
                        <table className="w-full text-[length:var(--a-text-sm)]">
                          <thead>
                            <tr className="text-left text-[length:var(--a-text-xs)] text-a-fg-muted">
                              <th className="py-1 pr-2">Réf</th>
                              <th className="py-1 pr-2">Produit</th>
                              <th className="py-1 pr-2 text-right">Commandé</th>
                              <th className="py-1 pr-2 text-right">Disponible</th>
                              <th className="py-1 text-right">Total ligne</th>
                            </tr>
                          </thead>
                          <tbody>
                            {o.lines.map((l) => {
                              const short =
                                parseFloat(l.availableQty) <
                                parseFloat(l.qty);
                              return (
                                <tr
                                  key={l.productId}
                                  className="border-t border-a-line/50"
                                >
                                  <td className="a-mono py-1 pr-2">
                                    {l.sku ?? "—"}
                                  </td>
                                  <td className="py-1 pr-2">
                                    {l.name ?? "—"}{" "}
                                    <span className="text-a-fg-subtle">
                                      {l.uom ?? ""}
                                    </span>
                                  </td>
                                  <td className="a-mono a-tabular py-1 pr-2 text-right">
                                    {l.qty}
                                  </td>
                                  <td
                                    className={`a-mono a-tabular py-1 pr-2 text-right ${short ? "font-medium text-a-danger" : ""}`}
                                  >
                                    {l.availableQty}
                                  </td>
                                  <td className="a-mono a-tabular py-1 text-right">
                                    {l.lineTotal}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ) : null}
      </APageBody>

      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .dlv-prep-sheet, .dlv-prep-sheet * { visibility: visible !important; }
          .dlv-prep-sheet {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
        }
      `}</style>
    </>
  );
}

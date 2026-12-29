"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  ADialog,
  AErrorState,
  AFilterBar,
  AForbiddenState,
  AInput,
  APageBody,
  AScreenHeader,
  ASkeleton,
} from "@/components/a";
import {
  fetchPreparationSheet,
  fetchSalesDrivers,
  sendPreparationSheet,
  updateSalesOrder,
  type SalesDriver,
  type SalesPreparationSheet,
} from "@/lib/sales";
import { withDocSealMode } from "@/lib/doc-seal-mode";
import { DocumentActions } from "@/components/document-actions";

type Load =
  | { kind: "loading" }
  | { kind: "ok"; data: SalesPreparationSheet }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type SortBy = "date" | "client";

type Preview =
  | { mode: "driver"; driverId: string; label: string }
  | { mode: "general"; label: string };

type Channel = "PORTAL" | "EMAIL" | "WHATSAPP";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function driverKey(d: SalesPreparationSheet["drivers"][number]): string {
  return d.driverId ?? `__free__${d.driverLabel}`;
}

function fmtQtyByUom(
  entries: SalesPreparationSheet["totals"]["qtyByUom"],
): string {
  if (!entries.length) return "—";
  return entries
    .map((e) => `${e.ordered}${e.uom ? ` ${e.uom}` : ""}`)
    .join(" · ");
}

function qtyNumber(value: string): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function fmtQty(value: number): string {
  return Number(value.toFixed(3)).toString();
}

type ClientTotalsGroup = {
  customerId: string;
  label: string;
  orderCount: number;
  articles: Array<{
    productId: string;
    label: string;
    uom: string | null;
    total: number;
  }>;
};

/** Totaux marchandises par client : kg et pièces restent séparés par produit. */
function buildClientTotals(
  orders: SalesPreparationSheet["drivers"][number]["orders"],
): ClientTotalsGroup[] {
  const byClient = new Map<
    string,
    {
      label: string;
      orderCount: number;
      articles: Map<
        string,
        { productId: string; label: string; uom: string | null; total: number }
      >;
    }
  >();
  for (const o of orders) {
    let client = byClient.get(o.customerId);
    if (!client) {
      client = {
        label: o.customerName ?? o.customerCode ?? "Client",
        orderCount: 0,
        articles: new Map(),
      };
      byClient.set(o.customerId, client);
    }
    client.orderCount += 1;
    for (const l of o.lines) {
      const entry = client.articles.get(l.productId);
      if (entry) {
        entry.total += qtyNumber(l.qty);
      } else {
        client.articles.set(l.productId, {
          productId: l.productId,
          label: `${l.sku ? `${l.sku} — ` : ""}${l.name ?? "Article"}`,
          uom: l.uom,
          total: qtyNumber(l.qty),
        });
      }
    }
  }
  return [...byClient.entries()]
    .map(([customerId, c]) => ({
      customerId,
      label: c.label,
      orderCount: c.orderCount,
      articles: [...c.articles.values()].sort((a, b) =>
        a.label.localeCompare(b.label),
      ),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function ClientTotals({
  orders,
}: {
  orders: SalesPreparationSheet["drivers"][number]["orders"];
}) {
  const groups = buildClientTotals(orders);
  if (groups.length === 0) return null;
  return (
    <div className="rounded-[var(--a-radius-sm)] border border-a-line/70 p-3">
      <p className="mb-2 text-[length:var(--a-text-xs)] font-medium uppercase tracking-wider text-a-fg-subtle">
        Totaux par client
      </p>
      <table className="w-full text-[length:var(--a-text-sm)]">
        <thead>
          <tr className="text-left text-[length:var(--a-text-xs)] text-a-fg-muted">
            <th className="py-1 pr-2">Client / produit</th>
            <th className="py-1 text-right">Total</th>
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.customerId}>
            <tr className="border-t border-a-line/50">
              <td colSpan={2} className="py-1 pr-2 font-medium">
                {group.label}
                <span className="ml-2 text-[length:var(--a-text-xs)] font-normal text-a-fg-muted">
                  {group.orderCount} commande(s)
                </span>
              </td>
            </tr>
            {group.articles.map((article) => (
              <tr key={article.productId} className="border-t border-a-line/40">
                <td className="py-1 pr-2">
                  {article.label}{" "}
                  <span className="text-a-fg-subtle">{article.uom ?? ""}</span>
                </td>
                <td className="a-mono a-tabular py-1 text-right">
                  {fmtQty(article.total)}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

export default function DeliveryPreparationSheetPage() {
  const [date, setDate] = useState(today());
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [driverFilter, setDriverFilter] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("date");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [employees, setEmployees] = useState<SalesDriver[]>([]);
  const [sendOpen, setSendOpen] = useState(false);
  const [sendEmployee, setSendEmployee] = useState("");
  const [channel, setChannel] = useState<Channel>("EMAIL");
  const [sendBusy, setSendBusy] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());
  const [assignDriver, setAssignDriver] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignFeedback, setAssignFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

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

  useEffect(() => {
    void fetchSalesDrivers().then((res) => {
      if (res.ok) setEmployees(res.items);
    });
  }, []);

  const sheet = state.kind === "ok" ? state.data : null;

  const pdfUrl = useCallback(
    (p: Preview): string => {
      const params = new URLSearchParams({ mode: p.mode });
      if (date.trim()) params.set("date", date.trim());
      if (p.mode === "driver") params.set("driverId", p.driverId);
      return withDocSealMode(
        `/api/v1/sales/preparation-sheet/pdf?${params.toString()}`,
      );
    },
    [date],
  );

  const visibleDrivers = useMemo(() => {
    if (!sheet) return [];
    return sheet.drivers
      .filter((d) => !driverFilter || driverKey(d) === driverFilter)
      .map((d) => {
        const orders = [...d.orders].sort((a, b) => {
          if (sortBy === "client") {
            const byClient = (a.customerName ?? a.customerCode ?? "").localeCompare(
              b.customerName ?? b.customerCode ?? "",
              "fr",
            );
            if (byClient !== 0) return byClient;
          }
          const byDate = (a.requestedDate ?? "").localeCompare(
            b.requestedDate ?? "",
          );
          if (byDate !== 0) return byDate;
          return a.number.localeCompare(b.number);
        });
        return { ...d, orders };
      });
  }, [sheet, driverFilter, sortBy]);

  const allOrders = useMemo(
    () =>
      sheet
        ? sheet.drivers.flatMap((d) =>
            d.orders.map((o) => ({
              orderId: o.orderId,
              number: o.number,
              version: o.version,
              driverId: d.driverId,
            })),
          )
        : [],
    [sheet],
  );

  function toggleOrder(orderId: string) {
    setSelectedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  }

  function toggleAllOrders() {
    setSelectedOrders((prev) =>
      prev.size === allOrders.length
        ? new Set()
        : new Set(allOrders.map((o) => o.orderId)),
    );
  }

  async function assignSelected() {
    if (!assignDriver || selectedOrders.size === 0) return;
    const target = assignDriver === "__none__" ? null : assignDriver;
    const targetLabel =
      target == null
        ? "sans livreur"
        : (employees.find((e) => e.id === target)?.displayName ?? "ce livreur");
    setAssignBusy(true);
    setAssignFeedback(null);
    let changed = 0;
    const errors: string[] = [];
    for (const order of allOrders) {
      if (!selectedOrders.has(order.orderId)) continue;
      if (order.driverId === target) continue;
      const res = await updateSalesOrder(order.orderId, {
        version: order.version,
        preferredDriverId: target,
      });
      if (res.ok) changed += 1;
      else errors.push(`${order.number} : ${res.message}`);
    }
    setAssignBusy(false);
    setSelectedOrders(new Set());
    await load(date);
    setAssignFeedback(
      errors.length
        ? {
            ok: false,
            text: `${changed} commande(s) affectée(s) — ${errors.length} échec(s) : ${errors.join(" ; ")}`,
          }
        : {
            ok: true,
            text:
              changed === 0
                ? `Aucun changement : les commandes sélectionnées étaient déjà ${target == null ? "sans livreur" : `affectées à ${targetLabel}`}.`
                : `${changed} commande(s) affectée(s) ${target == null ? "sans livreur" : `à ${targetLabel}`}.`,
          },
    );
  }

  function openSendFor(driverId: string | null) {
    if (!driverId) return;
    setSendEmployee(driverId);
    setChannel("EMAIL");
    setSendFeedback(null);
    setCopied(false);
    setSendOpen(true);
  }

  const portalLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/employee-portal`
      : "/employee-portal";

  const selectedEmployee = employees.find((e) => e.id === sendEmployee);

  function waText(): string {
    const label = selectedEmployee?.displayName ?? "—";
    return [
      `Feuille de préparation — ${label} — ${date}`,
      "",
      "Connecte-toi au portail employé pour voir ta feuille et confirmer la préparation :",
      portalLink,
    ].join("\n");
  }

  function copyPortalLink() {
    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(portalLink).then(done, () => undefined);
    } else {
      done();
    }
  }

  async function runSend() {
    if (!sendEmployee) {
      setSendFeedback({
        ok: false,
        text: "Choisissez un employé (livreur).",
      });
      return;
    }
    if (channel === "EMAIL") {
      setSendBusy(true);
      setSendFeedback(null);
      const res = await sendPreparationSheet({
        date,
        employeeId: sendEmployee,
      });
      setSendBusy(false);
      setSendFeedback(
        res.ok
          ? { ok: true, text: `PDF envoyé à ${res.to ?? "l'employé"}.` }
          : { ok: false, text: res.message },
      );
      return;
    }
    if (channel === "WHATSAPP") {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(waText())}`,
        "_blank",
        "noopener",
      );
      return;
    }
    copyPortalLink();
    setSendFeedback({
      ok: true,
      text: "Lien portail copié — la feuille est aussi disponible dans l'appli de l'employé.",
    });
  }

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        breadcrumb={
          <Link href="/delivery" className="hover:text-a-fg">
            Livraison
          </Link>
        }
        kicker="Préparation"
        title="Feuille préparateur"
        description="Commandes confirmées groupées par livreur → client, avec quantités disponibles au dépôt (D333). Aperçu PDF obligatoire avant impression (D339)."
        primary={
          <div className="flex flex-wrap items-center gap-2">
            <AInput
              type="date"
              aria-label="Date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setSelectedOrders(new Set());
                setAssignFeedback(null);
                if (e.target.value) void load(e.target.value);
              }}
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
            <AButton asChild size="sm" variant="secondary">
              <Link href="/sales/cycle">Cycle de vente</Link>
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={!sheet}
              onClick={() =>
                setPreview({
                  mode: "general",
                  label: "Feuille générale — Production",
                })
              }
            >
              Aperçu général
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={!sheet}
              onClick={() => {
                setSendFeedback(null);
                setCopied(false);
                setSendOpen(true);
              }}
            >
              Envoyer
            </AButton>
            {state.kind === "ok" ? (
              <DocumentActions
                withPrint={false}
                withSend={false}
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
          <AErrorState
            message={state.message}
            retryable
            onRetry={() => void load(date)}
          />
        ) : null}

        {sheet ? (
          <div className="space-y-6">
            <AFilterBar
              filters={
                <>
                  <div className="space-y-1">
                    <label className="a-field-label" htmlFor="delivery-preparation-driver">Livreur</label>
                    <select
                      id="delivery-preparation-driver"
                      className="a-underlay h-9 w-48 rounded-[var(--a-radius-sm)] bg-transparent px-2 text-[length:var(--a-text-sm)]"
                      value={driverFilter}
                      onChange={(e) => setDriverFilter(e.target.value)}
                    >
                      <option value="">Tous les livreurs</option>
                      {sheet.drivers.map((d) => (
                        <option key={driverKey(d)} value={driverKey(d)}>
                          {d.driverLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="a-field-label" htmlFor="delivery-preparation-sort">Trier par</label>
                    <select
                      id="delivery-preparation-sort"
                      className="a-underlay h-9 w-44 rounded-[var(--a-radius-sm)] bg-transparent px-2 text-[length:var(--a-text-sm)]"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortBy)}
                    >
                      <option value="date">Date demandée</option>
                      <option value="client">Client</option>
                    </select>
                  </div>
                </>
              }
              utilities={
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Date : <span className="a-mono">{sheet.date ?? "—"}</span> ·{" "}
                  {sheet.drivers.length} livreur(s)
                </p>
              }
            />

            <div className="flex flex-wrap items-end gap-3 rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 px-3 py-2">
              <div className="space-y-1">
                <label className="a-field-label" htmlFor="assign-driver">
                  Regrouper sous un livreur
                </label>
                <select
                  id="assign-driver"
                  className="a-underlay h-9 w-52 rounded-[var(--a-radius-sm)] bg-transparent px-2 text-[length:var(--a-text-sm)]"
                  value={assignDriver}
                  onChange={(e) => setAssignDriver(e.target.value)}
                >
                  <option value="">Choisir un livreur…</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.displayName}
                    </option>
                  ))}
                  <option value="__none__">Retirer le livreur</option>
                </select>
              </div>
              <AButton
                type="button"
                size="sm"
                disabled={!assignDriver || selectedOrders.size === 0 || assignBusy}
                onClick={() => void assignSelected()}
              >
                {assignBusy
                  ? "Affectation…"
                  : `Affecter ${selectedOrders.size || 0} commande(s)`}
              </AButton>
              <AButton
                type="button"
                size="sm"
                variant="ghost"
                disabled={allOrders.length === 0}
                onClick={toggleAllOrders}
              >
                {selectedOrders.size === allOrders.length && allOrders.length > 0
                  ? "Tout désélectionner"
                  : "Tout sélectionner"}
              </AButton>
              <span className="ml-auto text-[length:var(--a-text-xs)] text-a-fg-muted">
                {selectedOrders.size} sélectionnée(s) / {allOrders.length}
              </span>
              {assignFeedback ? (
                <p
                  role={assignFeedback.ok ? "status" : "alert"}
                  className={`basis-full text-[length:var(--a-text-sm)] ${assignFeedback.ok ? "text-a-success" : "text-a-danger"}`}
                >
                  {assignFeedback.text}
                </p>
              ) : null}
            </div>

            {sheet.drivers.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucune commande confirmée pour cette date.
              </p>
            ) : null}

            {visibleDrivers.map((drv) => {
              const key = driverKey(drv);
              return (
                <section
                  key={key}
                  className="rounded-[var(--a-radius-md)] border border-a-line bg-a-surface p-4"
                >
                  <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[length:var(--a-text-md)] font-medium">
                      Livreur : {drv.driverLabel}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {drv.orders.length} commande(s) ·{" "}
                        {fmtQtyByUom(drv.totals.qtyByUom)}
                      </span>
                      <AButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={drv.driverId == null}
                        title={
                          drv.driverId == null
                            ? "Livreur en texte libre (avant D333) — feuille nominative impossible."
                            : undefined
                        }
                        onClick={() => {
                          if (!drv.driverId) return;
                          setPreview({
                            mode: "driver",
                            driverId: drv.driverId,
                            label: `Livreur : ${drv.driverLabel}`,
                          });
                        }}
                      >
                        Aperçu
                      </AButton>
                      <AButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={drv.driverId == null}
                        onClick={() => {
                          if (!drv.driverId) return;
                          window.open(
                            pdfUrl({
                              mode: "driver",
                              driverId: drv.driverId,
                              label: `Livreur : ${drv.driverLabel}`,
                            }),
                            "_blank",
                            "noopener",
                          );
                        }}
                      >
                        Imprimer
                      </AButton>
                      <AButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={drv.driverId == null}
                        onClick={() => openSendFor(drv.driverId)}
                      >
                        Envoyer
                      </AButton>
                    </div>
                  </header>
                  <div className="space-y-4">
                    {drv.orders.map((o) => (
                      <div
                        key={o.orderId}
                        className="rounded-[var(--a-radius-sm)] border border-a-line/70 p-3"
                      >
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            className="size-4"
                            checked={selectedOrders.has(o.orderId)}
                            onChange={() => toggleOrder(o.orderId)}
                            aria-label={`Sélectionner la commande ${o.number}`}
                          />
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
                              <th className="py-1 pr-2 text-right">
                                Disponible
                              </th>
                              <th className="py-1 text-right">Total ligne</th>
                            </tr>
                          </thead>
                          <tbody>
                            {o.lines.map((l) => {
                              const short =
                                parseFloat(l.availableQty) < parseFloat(l.qty);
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
                  <div className="mt-4">
                    <ClientTotals orders={drv.orders} />
                  </div>
                </section>
              );
            })}
          </div>
        ) : null}
      </APageBody>

      <ADialog
        open={preview != null}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
        title={preview?.label ?? "Aperçu"}
        description="Vérifiez la feuille avant impression — c'est le document remis au livreur / à la production."
        size="lg"
        className="h-[min(90vh,64rem)]"
        footer={
          <>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!preview) return;
                window.open(pdfUrl(preview), "_blank", "noopener");
              }}
            >
              Ouvrir / Imprimer
            </AButton>
            <AButton type="button" size="sm" onClick={() => setPreview(null)}>
              Fermer
            </AButton>
          </>
        }
      >
        {preview ? (
          <iframe
            title="Aperçu feuille de préparation"
            src={pdfUrl(preview)}
            className="h-full min-h-[50vh] w-full rounded-[var(--a-radius-sm)] border border-a-line bg-a-surface"
          />
        ) : null}
      </ADialog>

      <ADialog
        open={sendOpen}
        onOpenChange={(open) => {
          setSendOpen(open);
          if (!open) setSendFeedback(null);
        }}
        title="Envoyer la feuille de préparation"
        description="Choisissez l'employé (livreur) puis le canal : portail employé, email avec PDF, ou WhatsApp."
        footer={
          <>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setSendOpen(false)}
            >
              Fermer
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={sendBusy || employees.length === 0}
              onClick={() => void runSend()}
            >
              {channel === "EMAIL"
                ? "Envoyer l'email"
                : channel === "WHATSAPP"
                  ? "Ouvrir WhatsApp"
                  : copied
                    ? "Lien copié"
                    : "Copier le lien portail"}
            </AButton>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="a-field-label">Employé (livreur)</label>
            <select
              className="a-underlay h-9 w-full rounded-[var(--a-radius-sm)] bg-transparent px-2 text-[length:var(--a-text-sm)]"
              value={sendEmployee}
              onChange={(e) => setSendEmployee(e.target.value)}
            >
              <option value="">—</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.displayName}
                </option>
              ))}
            </select>
            {employees.length === 0 ? (
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Aucun livreur actif — vérifiez le module Livraison.
              </p>
            ) : null}
          </div>

          <fieldset className="space-y-2">
            <legend className="a-field-label">Canal</legend>
            {(
              [
                [
                  "PORTAL",
                  "Portail employé",
                  "La feuille est disponible dans l'appli de l'employé (page « Ma préparation ») ; copiez le lien à lui envoyer.",
                ],
                [
                  "EMAIL",
                  "Email — PDF joint",
                  "La feuille PDF nominative est envoyée à l'adresse email de l'employé (fiche RH).",
                ],
                [
                  "WHATSAPP",
                  "WhatsApp — texte + lien",
                  "Ouvre WhatsApp avec un message récapitulatif et le lien vers le portail employé.",
                ],
              ] as Array<[Channel, string, string]>
            ).map(([value, label, hint]) => (
              <label
                key={value}
                className="flex cursor-pointer items-start gap-2 rounded-[var(--a-radius-sm)] border border-a-line/70 p-2"
              >
                <input
                  type="radio"
                  name="prep-channel"
                  className="mt-1"
                  checked={channel === value}
                  onChange={() => setChannel(value)}
                />
                <span>
                  <span className="block text-[length:var(--a-text-sm)] font-medium">
                    {label}
                  </span>
                  <span className="block text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {hint}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          {channel === "PORTAL" ? (
            <div className="rounded-[var(--a-radius-sm)] bg-a-surface-3/60 p-3">
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Lien du portail employé :
              </p>
              <p className="a-mono break-all text-[length:var(--a-text-sm)]">
                {portalLink}
              </p>
            </div>
          ) : null}

          {channel === "WHATSAPP" ? (
            <div className="rounded-[var(--a-radius-sm)] bg-a-surface-3/60 p-3">
              <p className="mb-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
                Message (aperçu) :
              </p>
              <pre className="whitespace-pre-wrap text-[length:var(--a-text-sm)]">
                {selectedEmployee || sendEmployee
                  ? waText()
                  : "Choisissez un employé pour prévisualiser le message."}
              </pre>
            </div>
          ) : null}

          {sendFeedback ? (
            <p
              className={`text-[length:var(--a-text-sm)] ${sendFeedback.ok ? "text-a-success" : "text-a-danger"}`}
            >
              {sendFeedback.text}
            </p>
          ) : null}
        </div>
      </ADialog>
    </div>
  );
}

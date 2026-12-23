"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AInput,
  APageBody,
  APageSection,
  AScreenHeader,
  ASkeleton,
} from "@/components/a";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlNumber } from "@/lib/i18n/format";
import {
  confirmPortalPreparation,
  fetchPortalPreparationSheet,
  type PortalPreparationConfirmLine,
  type PortalPreparationConfirmReport,
  type PortalPreparationSheet,
} from "@/lib/employee-portal";

type Load =
  | { kind: "loading" }
  | { kind: "ok"; data: PortalPreparationSheet }
  | { kind: "error"; message: string };

type Edits = Record<string, { qty: string; observation: string }>;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function lineKey(orderId: string, productId: string): string {
  return `${orderId}|${productId}`;
}

function fmtQty(qty: string, locale: string): string {
  const n = Number(qty);
  if (!Number.isFinite(n)) return qty;
  return formatIntlNumber(n, locale, { maximumFractionDigits: 3 });
}

export default function EmployeePortalPreparationPage() {
  const intl = useIntlLocale();
  const [date, setDate] = useState(today());
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [edits, setEdits] = useState<Edits>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<PortalPreparationConfirmReport | null>(
    null,
  );

  const load = useCallback(async (d: string) => {
    setState({ kind: "loading" });
    setReport(null);
    setError(null);
    const res = await fetchPortalPreparationSheet(d);
    if (res.status === 401) {
      window.location.reload();
      return;
    }
    if (res.data == null) {
      setState({
        kind: "error",
        message: res.message ?? "Feuille indisponible.",
      });
      return;
    }
    setState({ kind: "ok", data: res.data });
  }, []);

  useEffect(() => {
    void load(date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sheet = state.kind === "ok" ? state.data : null;

  /** Tous les groupes renvoyés appartiennent au livreur connecté (API filtrée). */
  const clientGroups = useMemo(() => {
    if (!sheet) return [];
    const groups = new Map<
      string,
      {
        customerId: string;
        customerName: string;
        orders: PortalPreparationSheet["drivers"][number]["orders"];
      }
    >();
    for (const drv of sheet.drivers) {
      for (const o of drv.orders) {
        const id = o.customerId;
        let group = groups.get(id);
        if (!group) {
          group = {
            customerId: id,
            customerName: o.customerName ?? o.customerCode ?? "Client",
            orders: [],
          };
          groups.set(id, group);
        }
        group.orders.push(o);
      }
    }
    return [...groups.values()].sort((a, b) =>
      a.customerName.localeCompare(b.customerName, "fr"),
    );
  }, [sheet]);

  const driverLabel = sheet?.drivers[0]?.driverLabel ?? null;

  function setLine(
    orderId: string,
    productId: string,
    patch: Partial<{ qty: string; observation: string }>,
  ): void {
    const key = lineKey(orderId, productId);
    setEdits((prev) => ({
      ...prev,
      [key]: {
        qty: prev[key]?.qty ?? "",
        observation: prev[key]?.observation ?? "",
        ...patch,
      },
    }));
  }

  function lineQty(
    orderId: string,
    productId: string,
    ordered: string,
  ): number {
    const raw = edits[lineKey(orderId, productId)]?.qty ?? ordered;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : NaN;
  }

  let invalidCount = 0;
  if (sheet) {
    for (const drv of sheet.drivers) {
      for (const o of drv.orders) {
        for (const l of o.lines) {
          if (Number.isNaN(lineQty(o.orderId, l.productId, l.qty)))
            invalidCount += 1;
        }
      }
    }
  }

  async function save(): Promise<void> {
    if (!sheet) return;
    setBusy(true);
    setError(null);
    const lines: PortalPreparationConfirmLine[] = [];
    for (const drv of sheet.drivers) {
      for (const o of drv.orders) {
        for (const l of o.lines) {
          const qty = lineQty(o.orderId, l.productId, l.qty);
          const observation =
            edits[lineKey(o.orderId, l.productId)]?.observation?.trim();
          lines.push({
            orderId: o.orderId,
            productId: l.productId,
            qty,
            ...(observation ? { observation } : {}),
          });
        }
      }
    }
    const res = await confirmPortalPreparation({ date, lines });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setReport(res.report);
  }

  return (
    <>
      <AScreenHeader
        kicker="Portail employé"
        title="Ma préparation"
        description={
          driverLabel
            ? `${driverLabel} — confirmez les quantités préparées par client (0 = non disponible).`
            : "Commandes confirmées à préparer — confirmez les quantités (0 = non disponible)."
        }
        primary={
          <div className="flex flex-wrap items-center gap-2">
            <AInput
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Date de préparation"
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
            <AButton
              type="button"
              size="sm"
              disabled={!sheet || busy || invalidCount > 0}
              onClick={() => void save()}
            >
              {busy ? "Enregistrement…" : "Enregistrer la préparation"}
            </AButton>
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

        {state.kind === "error" ? (
          <AErrorState
            message={state.message}
            retryable
            onRetry={() => void load(date)}
          />
        ) : null}

        {error ? (
          <p className="mb-3 text-[length:var(--a-text-sm)] text-a-danger">
            {error}
          </p>
        ) : null}

        {report ? (
          <APageSection title="Résultat de l'enregistrement" bare>
            <div className="space-y-3">
              {report.prepared.length > 0 ? (
                <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2 px-3 py-2">
                  <p className="text-[length:var(--a-text-sm)] font-medium text-a-success">
                    {report.prepared.length} commande(s) préparée(s)
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {report.prepared.map((p) => (
                      <li
                        key={p.orderId}
                        className="text-[length:var(--a-text-xs)] text-a-fg-subtle"
                      >
                        <span className="a-mono">{p.number}</span> · feuille de
                        production <span className="a-mono">{p.worksheetNumber}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {report.skipped.length > 0 ? (
                <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2 px-3 py-2">
                  <p className="text-[length:var(--a-text-sm)] font-medium">
                    {report.skipped.length} commande(s) ignorée(s)
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {report.skipped.map((s) => (
                      <li
                        key={s.orderId}
                        className="text-[length:var(--a-text-xs)] text-a-fg-subtle"
                      >
                        <span className="a-mono">{s.number}</span> · {s.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <AButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void load(date)}
              >
                Recharger la feuille
              </AButton>
            </div>
          </APageSection>
        ) : null}

        {sheet && clientGroups.length === 0 ? (
          <AEmptyState
            title="Rien à préparer"
            description="Aucune commande confirmée ne vous est assignée pour cette date."
          />
        ) : null}

        {clientGroups.map((group) => (
          <APageSection
            key={group.customerId}
            title={group.customerName}
            description={`${group.orders.length} commande(s)`}
            bare
          >
            <div className="space-y-3">
              {group.orders.map((o) => (
                <div
                  key={o.orderId}
                  className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-2 p-3"
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="a-mono text-[length:var(--a-text-sm)] font-medium">
                      {o.number}
                    </span>
                    {o.stockShortage ? (
                      <ABadge tone="warning">Rupture stock</ABadge>
                    ) : null}
                    <span className="ml-auto text-[length:var(--a-text-xs)] text-a-fg-muted">
                      à livrer {o.requestedDate?.slice(0, 10) ?? "—"}
                    </span>
                  </div>
                  <table className="w-full text-[length:var(--a-text-sm)]">
                    <thead>
                      <tr className="text-left text-[length:var(--a-text-xs)] text-a-fg-muted">
                        <th className="py-1 pr-2">Produit</th>
                        <th className="py-1 pr-2 text-right">Commandé</th>
                        <th className="py-1 pr-2 text-right">Préparé</th>
                        <th className="py-1">Observation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {o.lines.map((l) => {
                        const key = lineKey(o.orderId, l.productId);
                        const qty = edits[key]?.qty ?? l.qty;
                        const observation = edits[key]?.observation ?? "";
                        const parsed = Number(qty);
                        const invalid =
                          qty.trim() !== "" &&
                          (!Number.isFinite(parsed) || parsed < 0);
                        return (
                          <tr
                            key={l.productId}
                            className="border-t border-a-line/50"
                          >
                            <td className="py-1 pr-2">
                              {l.name ?? l.sku ?? "—"}{" "}
                              <span className="text-a-fg-subtle">
                                {l.uom ?? ""}
                              </span>
                            </td>
                            <td className="a-mono a-tabular py-1 pr-2 text-right">
                              {fmtQty(l.qty, intl)}
                            </td>
                            <td className="py-1 pr-2 text-right">
                              <AInput
                                type="number"
                                min={0}
                                step="0.001"
                                value={qty}
                                aria-label={`Quantité préparée — ${l.name ?? l.sku ?? l.productId}`}
                                className={`a-mono a-tabular w-24 text-right ${invalid ? "border-a-danger" : ""}`}
                                onChange={(e) =>
                                  setLine(o.orderId, l.productId, {
                                    qty: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="py-1">
                              <AInput
                                type="text"
                                value={observation}
                                maxLength={240}
                                placeholder="poids réel, non dispo…"
                                aria-label={`Observation — ${l.name ?? l.sku ?? l.productId}`}
                                className="w-full"
                                onChange={(e) =>
                                  setLine(o.orderId, l.productId, {
                                    observation: e.target.value,
                                  })
                                }
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          </APageSection>
        ))}

        {invalidCount > 0 ? (
          <p className="mt-3 text-[length:var(--a-text-sm)] text-a-danger">
            {invalidCount} quantité(s) invalide(s) — saisissez un nombre ≥ 0
            (0 = non disponible).
          </p>
        ) : null}
      </APageBody>
    </>
  );
}

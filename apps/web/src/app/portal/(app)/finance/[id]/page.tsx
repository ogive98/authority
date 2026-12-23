"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ABadge } from "@/components/a/a-badge";
import { AErrorState } from "@/components/a/a-error-state";
import { APageBody } from "@/components/a/a-page-body";
import { AScreenHeader } from "@/components/a/a-screen-header";
import { ASkeleton } from "@/components/a/a-skeleton";
import {
  ASoftTable,
  ASoftThead,
  ASoftTr,
} from "@/components/a/a-soft-table";
import {
  fetchPortalOpenItem,
  portalOpenItemBadgeTone,
  portalOpenItemStatusLabel,
  PORTAL_FINANCE_PATH,
  shouldHidePortal,
  type PortalOpenItem,
} from "@/lib/customer-portal";
import { useRouteParam } from "@/lib/use-route-param";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; data: PortalOpenItem }
  | { kind: "error"; message: string };

export default function PortalFinanceDetailPage() {
  const id = useRouteParam("id");
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async () => {
    if (!id) {
      setState({ kind: "error", message: "Identifiant manquant." });
      return;
    }
    setState({ kind: "loading" });
    try {
      const { status, data } = await fetchPortalOpenItem(id);

      if (shouldHidePortal(status) || status === 404) {
        setState({ kind: "error", message: "Créance introuvable." });
        return;
      }

      if (status !== 200 || !data) {
        setState({
          kind: "error",
          message: "Impossible de charger cette créance.",
        });
        return;
      }

      setState({ kind: "ready", data });
    } catch {
      setState({ kind: "error", message: "Réseau indisponible." });
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === "loading") {
    return (
      <div>
        <AScreenHeader kicker="Customer Portal" title="Créance" />
        <APageBody>
          <ASkeleton className="h-40 w-full" />
        </APageBody>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div>
        <AScreenHeader kicker="Customer Portal" title="Créance" />
        <APageBody>
          <AErrorState message={state.message} retryable={false} />
        </APageBody>
      </div>
    );
  }

  const { data } = state;

  return (
    <div>
      <AScreenHeader
        kicker="Customer Portal"
        title={data.number}
        description={data.label ?? "Créance AR (lecture seule)"}
        actions={
          <Link
            href={PORTAL_FINANCE_PATH}
            className="inline-flex items-center gap-1.5 text-[length:var(--a-text-sm)] text-a-accent hover:underline"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Finance
          </Link>
        }
      />
      <APageBody>
        <div className="flex flex-wrap items-center gap-3">
          <ABadge tone={portalOpenItemBadgeTone(data.status)}>
            {portalOpenItemStatusLabel(data.status)}
          </ABadge>
          <span className="a-mono a-tabular text-[length:var(--a-text-sm)]">
            Ouvert {data.amountOpen} / {data.amountTotal} {data.currency}
          </span>
          {data.dueDate ? (
            <span className="a-mono text-[length:var(--a-text-sm)] text-a-fg-muted">
              Échéance {data.dueDate}
            </span>
          ) : null}
        </div>

        <section className="space-y-2">
          <h2 className="px-1 text-[length:var(--a-text-xs)] font-medium uppercase tracking-wider text-a-fg-subtle">
            Encaissements
          </h2>
          {data.allocations.length === 0 ? (
            <p className="a-underlay rounded-md px-4 py-3 text-[length:var(--a-text-sm)] text-a-fg-muted">
              Aucun encaissement enregistré.
            </p>
          ) : (
            <ASoftTable>
              <ASoftThead>
                <tr>
                  <th className="a-table-cell font-medium">Date</th>
                  <th className="a-table-cell font-medium">Montant</th>
                  <th className="a-table-cell font-medium">Note</th>
                </tr>
              </ASoftThead>
              <tbody>
                {data.allocations.map((a, i) => (
                  <ASoftTr key={`${a.paidAt}-${i}`}>
                    <td className="a-mono a-table-cell text-a-fg-muted">
                      {a.paidAt.slice(0, 10)}
                    </td>
                    <td className="a-mono a-tabular a-table-cell">
                      {a.amount} {data.currency}
                    </td>
                    <td className="a-table-cell text-a-fg-muted">
                      {a.note ?? "—"}
                    </td>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )}
        </section>
      </APageBody>
    </div>
  );
}

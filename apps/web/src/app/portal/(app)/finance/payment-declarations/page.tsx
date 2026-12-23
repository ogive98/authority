"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ABadge } from "@/components/a/a-badge";
import { AButton } from "@/components/a/a-button";
import { AEmptyState } from "@/components/a/a-empty-state";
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
  PORTAL_FINANCE_PATH,
  PORTAL_FINANCE_PAYMENT_DECLARATIONS_PATH,
  fetchPortalPaymentDeclarations,
  portalPaymentDeclarationBadgeTone,
  portalPaymentDeclarationStatusLabel,
  portalPaymentMethodLabel,
  type PortalPaymentDeclaration,
} from "@/lib/customer-portal";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; items: PortalPaymentDeclaration[] }
  | { kind: "error"; message: string };

export default function PortalPaymentDeclarationsPage() {
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const { status, data } = await fetchPortalPaymentDeclarations({
        limit: 50,
      });
      if (status !== 200 || !data) {
        setState({
          kind: "error",
          message:
            status === 401 || status === 403
              ? "Session portail expirée ou refusée."
              : "Impossible de charger les déclarations.",
        });
        return;
      }
      setState({ kind: "ready", items: data.items });
    } catch {
      setState({ kind: "error", message: "Réseau indisponible." });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === "loading") {
    return (
      <>
        <AScreenHeader kicker="Customer Portal" title="Déclarations" />
        <APageBody>
          <ASkeleton className="h-40 w-full" />
        </APageBody>
      </>
    );
  }
  if (state.kind === "error") {
    return (
      <>
        <AScreenHeader kicker="Customer Portal" title="Déclarations" />
        <APageBody>
          <AErrorState message={state.message} retryable={false} />
        </APageBody>
      </>
    );
  }

  const { items } = state;

  return (
    <>
      <AScreenHeader
        kicker="Customer Portal"
        title="Déclarations de paiement"
        description="Signalements soumis à l’ADV — sans encaissement automatique."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={PORTAL_FINANCE_PATH}
              className="inline-flex items-center gap-1.5 text-[length:var(--a-text-sm)] text-a-accent hover:underline"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Finance
            </Link>
            <Link
              href={`${PORTAL_FINANCE_PAYMENT_DECLARATIONS_PATH}/new`}
            >
              <AButton type="button">Déclarer</AButton>
            </Link>
          </div>
        }
      />
      <APageBody>
        {items.length === 0 ? (
          <AEmptyState
            title="Aucune déclaration"
            description="Signalez un paiement déjà effectué pour informer l’ADV."
            canAct={false}
          />
        ) : (
          <ASoftTable className="min-w-[560px]">
            <ASoftThead>
              <tr>
                <th className="a-table-cell font-medium">N°</th>
                <th className="a-table-cell font-medium">Montant</th>
                <th className="a-table-cell font-medium">Mode</th>
                <th className="a-table-cell font-medium">Date</th>
                <th className="a-table-cell font-medium">Statut</th>
              </tr>
            </ASoftThead>
            <tbody>
              {items.map((row) => (
                <ASoftTr key={row.id}>
                  <td className="a-table-cell">
                    <Link
                      href={`${PORTAL_FINANCE_PAYMENT_DECLARATIONS_PATH}/${row.id}`}
                      className="a-mono font-medium text-a-accent hover:underline"
                    >
                      {row.number}
                    </Link>
                  </td>
                  <td className="a-mono a-tabular a-table-cell">
                    {row.amount} {row.currency}
                  </td>
                  <td className="a-table-cell">
                    {portalPaymentMethodLabel(row.method)}
                  </td>
                  <td className="a-mono a-table-cell text-a-fg-muted">
                    {row.paymentDate}
                  </td>
                  <td className="a-table-cell">
                    <ABadge
                      tone={portalPaymentDeclarationBadgeTone(row.status)}
                    >
                      {portalPaymentDeclarationStatusLabel(row.status)}
                    </ABadge>
                  </td>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
        )}
      </APageBody>
    </>
  );
}

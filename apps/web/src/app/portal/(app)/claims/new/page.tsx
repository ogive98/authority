"use client";

import { useCallback, useEffect, useState } from "react";
import { AErrorState } from "@/components/a/a-error-state";
import { APageBody } from "@/components/a/a-page-body";
import { AScreenHeader } from "@/components/a/a-screen-header";
import { ASkeleton } from "@/components/a/a-skeleton";
import { PortalNewClaimForm } from "@/components/portal/portal-new-claim-form";
import {
  fetchDeliveries,
  fetchOrders,
  type PortalDelivery,
  type PortalOrder,
} from "@/lib/customer-portal";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; orders: PortalOrder[]; deliveries: PortalDelivery[] }
  | { kind: "error"; message: string };

export default function PortalNewClaimPage() {
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const [
        { status: oStatus, data: orders },
        { status: dStatus, data: deliveries },
      ] = await Promise.all([
        fetchOrders({ limit: 50 }),
        fetchDeliveries({ limit: 50 }),
      ]);

      if (oStatus !== 200 || dStatus !== 200 || !orders || !deliveries) {
        setState({
          kind: "error",
          message:
            oStatus === 401 ||
            oStatus === 403 ||
            dStatus === 401 ||
            dStatus === 403
              ? "Session portail expirée ou refusée."
              : "Impossible de préparer le formulaire.",
        });
        return;
      }

      setState({
        kind: "ready",
        orders: orders.items,
        deliveries: deliveries.items,
      });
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
        <AScreenHeader kicker="Customer Portal" title="Nouvelle réclamation" />
        <APageBody>
          <ASkeleton className="h-40 w-full" />
        </APageBody>
      </>
    );
  }
  if (state.kind === "error") {
    return (
      <APageBody>
        <AErrorState message={state.message} retryable={false} />
      </APageBody>
    );
  }

  const { orders, deliveries } = state;

  return <PortalNewClaimForm orders={orders} deliveries={deliveries} />;
}

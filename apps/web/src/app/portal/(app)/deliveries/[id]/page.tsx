"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ABadge } from "@/components/a/a-badge";
import { AErrorState } from "@/components/a/a-error-state";
import { APageBody } from "@/components/a/a-page-body";
import { AScreenHeader } from "@/components/a/a-screen-header";
import { ASkeleton } from "@/components/a/a-skeleton";
import { PortalPackageJourney } from "@/components/portal/portal-package-journey";
import {
  fetchDelivery,
  portalDeliveryBadgeTone,
  portalDeliveryStatusLabel,
  PORTAL_DELIVERIES_PATH,
  PORTAL_ORDERS_PATH,
  type PortalDelivery,
} from "@/lib/customer-portal";
import { useRouteParam } from "@/lib/use-route-param";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; delivery: PortalDelivery }
  | { kind: "error"; message: string };

export default function PortalDeliveryDetailPage() {
  const id = useRouteParam("id");
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async () => {
    if (!id) {
      setState({ kind: "error", message: "Identifiant manquant." });
      return;
    }
    setState({ kind: "loading" });
    try {
      const { status, data: delivery } = await fetchDelivery(id);

      if (status === 404) {
        setState({ kind: "error", message: "Livraison introuvable." });
        return;
      }

      if (status !== 200 || !delivery) {
        setState({
          kind: "error",
          message: "Impossible de charger cette livraison.",
        });
        return;
      }

      setState({ kind: "ready", delivery });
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
        <AScreenHeader kicker="Customer Portal" title="Livraison" />
        <APageBody>
          <ASkeleton className="h-40 w-full" />
        </APageBody>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div>
        <AScreenHeader kicker="Customer Portal" title="Livraison" />
        <APageBody>
          <AErrorState message={state.message} retryable={false} />
          <p className="mt-4">
            <Link
              href={PORTAL_DELIVERIES_PATH}
              className="inline-flex items-center gap-1.5 text-[length:var(--a-text-sm)] text-a-accent hover:underline"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Retour aux livraisons
            </Link>
          </p>
        </APageBody>
      </div>
    );
  }

  const { delivery } = state;

  return (
    <div>
      <AScreenHeader
        kicker="Customer Portal"
        title={delivery.number}
        description="Suivi d’expédition — schéma interactif du statut réel"
        actions={
          <Link
            href={PORTAL_DELIVERIES_PATH}
            className="inline-flex items-center gap-1.5 text-[length:var(--a-text-sm)] text-a-accent hover:underline"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Livraisons
          </Link>
        }
      />
      <APageBody>
        <PortalPackageJourney delivery={delivery} />

        <div className="a-underlay rounded-md grid gap-4 p-[var(--a-space-5)] sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Statut
            </p>
            <div className="mt-1">
              <ABadge tone={portalDeliveryBadgeTone(delivery.status)}>
                {portalDeliveryStatusLabel(delivery.status)}
              </ABadge>
            </div>
          </div>
          <div>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Commande
            </p>
            <p className="mt-1 text-[length:var(--a-text-sm)]">
              {delivery.orderNumber ? (
                <Link
                  href={`${PORTAL_ORDERS_PATH}/${delivery.orderId}`}
                  className="a-mono text-a-accent hover:underline"
                >
                  {delivery.orderNumber}
                </Link>
              ) : (
                "—"
              )}
            </p>
          </div>
          <div>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Livreur
            </p>
            <p className="mt-1 text-[length:var(--a-text-sm)]">
              {delivery.driverLabel ?? "—"}
            </p>
          </div>
          <div>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Assigné
            </p>
            <p className="a-mono mt-1 text-[length:var(--a-text-sm)]">
              {delivery.assignedAt?.slice(0, 16).replace("T", " ") ?? "—"}
            </p>
          </div>
          <div>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              En route
            </p>
            <p className="a-mono mt-1 text-[length:var(--a-text-sm)]">
              {delivery.dispatchedAt?.slice(0, 16).replace("T", " ") ?? "—"}
            </p>
          </div>
          <div>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Terminé
            </p>
            <p className="a-mono mt-1 text-[length:var(--a-text-sm)]">
              {delivery.completedAt?.slice(0, 16).replace("T", " ") ?? "—"}
            </p>
          </div>
        </div>

        {delivery.status === "FAILED" && delivery.failReason ? (
          <div className="a-underlay rounded-md bg-a-warning-soft/40 p-[var(--a-space-4)]">
            <p className="text-[length:var(--a-text-xs)] text-a-warning-fg">
              Motif d’échec
            </p>
            <p className="mt-1 text-[length:var(--a-text-sm)] text-a-fg">
              {delivery.failReason}
            </p>
          </div>
        ) : null}
      </APageBody>
    </div>
  );
}

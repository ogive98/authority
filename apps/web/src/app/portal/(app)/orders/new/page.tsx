"use client";

import { useCallback, useEffect, useState } from "react";
import { AErrorState } from "@/components/a/a-error-state";
import { APageBody } from "@/components/a/a-page-body";
import { AScreenHeader } from "@/components/a/a-screen-header";
import { ASkeleton } from "@/components/a/a-skeleton";
import { PortalNewOrderForm } from "@/components/portal/portal-new-order-form";
import {
  fetchCatalog,
  fetchPortalMe,
  type PortalCatalogItem,
} from "@/lib/customer-portal";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; catalog: PortalCatalogItem[]; blocked: boolean }
  | { kind: "error"; message: string };

export default function PortalNewOrderPage() {
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const [{ status: catStatus, data: catalog }, { data: me }] =
        await Promise.all([fetchCatalog({ limit: 100 }), fetchPortalMe()]);

      if (catStatus !== 200 || !catalog) {
        setState({
          kind: "error",
          message:
            catStatus === 401 || catStatus === 403
              ? "Session portail expirée ou refusée."
              : "Impossible de charger le catalogue.",
        });
        return;
      }

      setState({
        kind: "ready",
        catalog: catalog.items,
        blocked: me?.customer.blocked === true,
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
        <AScreenHeader kicker="Customer Portal" title="Nouvelle commande" />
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

  const { catalog, blocked } = state;

  return <PortalNewOrderForm catalog={catalog} blocked={blocked} />;
}

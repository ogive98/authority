"use client";

import { useCallback, useEffect, useState } from "react";
import { AErrorState } from "@/components/a/a-error-state";
import { APageBody } from "@/components/a/a-page-body";
import { AScreenHeader } from "@/components/a/a-screen-header";
import { ASkeleton } from "@/components/a/a-skeleton";
import { PortalNewPaymentDeclarationForm } from "@/components/portal/portal-new-payment-declaration-form";
import {
  fetchPortalOpenItems,
  type PortalOpenItem,
} from "@/lib/customer-portal";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; openItems: PortalOpenItem[] }
  | { kind: "error"; message: string };

export default function PortalNewPaymentDeclarationPage() {
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const { status, data } = await fetchPortalOpenItems({ limit: 50 });

      if (status !== 200 || !data) {
        setState({
          kind: "error",
          message:
            status === 401 || status === 403
              ? "Session portail expirée ou refusée."
              : "Impossible de préparer le formulaire.",
        });
        return;
      }

      setState({ kind: "ready", openItems: data.items });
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
        <AScreenHeader kicker="Customer Portal" title="Déclarer un paiement" />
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

  const { openItems } = state;

  return <PortalNewPaymentDeclarationForm openItems={openItems} />;
}

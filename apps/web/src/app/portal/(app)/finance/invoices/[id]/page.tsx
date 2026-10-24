"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ABadge } from "@/components/a/a-badge";
import { AErrorState } from "@/components/a/a-error-state";
import { APageBody } from "@/components/a/a-page-body";
import { AScreenHeader } from "@/components/a/a-screen-header";
import { ASkeleton } from "@/components/a/a-skeleton";
import {
  fetchPortalInvoice,
  portalInvoiceBadgeTone,
  portalInvoiceStatusLabel,
  PORTAL_FINANCE_PATH,
  shouldHidePortal,
  type PortalInvoice,
} from "@/lib/customer-portal";
import { useRouteParam } from "@/lib/use-route-param";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; data: PortalInvoice }
  | { kind: "error"; message: string };

export default function PortalInvoiceDetailPage() {
  const id = useRouteParam("id");
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async () => {
    if (!id) {
      setState({ kind: "error", message: "Identifiant manquant." });
      return;
    }
    setState({ kind: "loading" });
    try {
      const { status, data } = await fetchPortalInvoice(id);

      if (shouldHidePortal(status) || status === 404) {
        setState({ kind: "error", message: "Facture introuvable." });
        return;
      }

      if (status !== 200 || !data) {
        setState({
          kind: "error",
          message: "Impossible de charger cette facture.",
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
        <AScreenHeader kicker="Customer Portal" title="Facture" />
        <APageBody>
          <ASkeleton className="h-40 w-full" />
        </APageBody>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div>
        <AScreenHeader kicker="Customer Portal" title="Facture" />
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
        description={data.label ?? "Facture (lecture seule)"}
        actions={
          <Link
            href={PORTAL_FINANCE_PATH}
            className="text-[length:var(--a-text-sm)] text-a-accent hover:underline"
          >
            ← Finance
          </Link>
        }
      />
      <APageBody>
        <div className="flex flex-wrap items-center gap-3">
          <ABadge tone={portalInvoiceBadgeTone(data.status)}>
            {portalInvoiceStatusLabel(data.status)}
          </ABadge>
          <span className="a-mono a-tabular text-[length:var(--a-text-sm)]">
            {data.amountTotal} {data.currency}
          </span>
          {data.issuedAt ? (
            <span className="a-mono text-[length:var(--a-text-sm)] text-a-fg-muted">
              Émise {data.issuedAt.slice(0, 10)}
            </span>
          ) : null}
          {data.dueDate ? (
            <span className="a-mono text-[length:var(--a-text-sm)] text-a-fg-muted">
              Échéance {data.dueDate}
            </span>
          ) : null}
        </div>

        {data.openItemId ? (
          <p className="text-[length:var(--a-text-sm)]">
            <Link
              href={`${PORTAL_FINANCE_PATH}/${data.openItemId}`}
              className="text-a-accent hover:underline"
            >
              Voir la créance associée →
            </Link>
          </p>
        ) : null}
      </APageBody>
    </div>
  );
}

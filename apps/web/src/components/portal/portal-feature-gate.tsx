"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AEmptyState } from "@/components/a/a-empty-state";
import {
  portalFeatureEnabled,
  type PortalFeatureMap,
} from "@/lib/portal-features";

/** Masque une section de portail désactivée dans Paramètres → Portails. */
export function PortalFeatureGate({
  base,
  features,
  children,
}: {
  base: string;
  features?: PortalFeatureMap;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const rest = pathname
    .slice(base.length)
    .split("/")
    .filter((segment) => segment.length > 0);
  const first = rest[0];

  if (first && !portalFeatureEnabled(features, first)) {
    return (
      <AEmptyState
        title="Fonctionnalité désactivée"
        description="Cette section n'est pas activée pour votre compte. Contactez votre administrateur."
        actionLabel="Retour à l'accueil"
        onAction={() => {
          window.location.href = base;
        }}
      />
    );
  }

  return <>{children}</>;
}

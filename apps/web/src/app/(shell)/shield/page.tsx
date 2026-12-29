"use client";

import { APageBody, AScreenHeader } from "@/components/a";
import { ShieldOverview } from "@/components/shield/shield-overview";

export default function ShieldPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="AUTHORITY SHIELD"
        title="SHIELD"
        description="Centre de sécurité — sauvegardes, journal d’audit, diagnostic et état logiciel. Les modules existants restent la source de vérité."
      />
      <APageBody>
        <ShieldOverview />
      </APageBody>
    </div>
  );
}

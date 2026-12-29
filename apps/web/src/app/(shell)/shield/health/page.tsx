"use client";

import { APageBody, AScreenHeader } from "@/components/a";
import { ShieldHealth } from "@/components/shield/shield-health";

export default function ShieldHealthPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="AUTHORITY SHIELD"
        title="Santé logiciel"
        description="Base de données, Redis, workers Thunder, ressources, journal et intégrité — contrôles calculés à la demande."
      />
      <APageBody>
        <ShieldHealth />
      </APageBody>
    </div>
  );
}

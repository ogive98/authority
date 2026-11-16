"use client";

import { APageBody, AScreenHeader } from "@/components/a";
import { ShieldHealth } from "@/components/shield/shield-health";

export default function ShieldHealthPage() {
  return (
    <>
      <AScreenHeader
        kicker="AUTHORITY SHIELD"
        title="Santé logiciel"
        description="Base de données, Redis, workers Thunder, ressources, journal et intégrité — contrôles calculés à la demande."
      />
      <APageBody>
        <ShieldHealth />
      </APageBody>
    </>
  );
}

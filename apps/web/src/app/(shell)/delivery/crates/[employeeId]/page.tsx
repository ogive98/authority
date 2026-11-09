"use client";

import { useParams } from "next/navigation";
import {
  AForbiddenState,
  APageBody,
  AScreenHeader,
} from "@/components/a";
import { CratesDriverPanel } from "@/components/delivery/crates-driver-panel";
import { shouldHideDeliveryRoute } from "@/lib/ops-visibility";
import { usePrefsStore } from "@/stores/prefs-store";
import { useShellStore } from "@/stores/shell-store";

export default function DeliveryCrateDriverPage() {
  const params = useParams<{ employeeId: string }>();
  const employeeId = params?.employeeId ?? "";
  const ghostEnabled = useShellStore((s) => s.ghostEnabled);
  const patchEnabled = useShellStore((s) => s.patchEnabled);
  const opsVisibility = usePrefsStore((s) => s.opsVisibility);
  const hide = shouldHideDeliveryRoute({
    ghostEnabled,
    patchEnabled,
    prefs: opsVisibility,
  });

  if (hide) {
    return (
      <>
        <AScreenHeader
          kicker="Logistique"
          title="Caisses masquées"
          description="Mode GHOST / PATCH — suivi des caisses masqué (préférence société)."
        />
        <APageBody>
          <AForbiddenState message="Caisses masquées en mode ops. Ajuster les préfs Admin (ops.*.hide_delivery)." />
        </APageBody>
      </>
    );
  }

  if (!employeeId) {
    return (
      <>
        <AScreenHeader kicker="Logistique" title="Fiche livreur" />
        <APageBody>
          <AForbiddenState message="Livreur introuvable." />
        </APageBody>
      </>
    );
  }

  return <CratesDriverPanel employeeId={employeeId} />;
}

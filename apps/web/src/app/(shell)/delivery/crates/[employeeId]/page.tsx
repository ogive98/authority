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
          title="Caisses & carburant"
          description="Le suivi des caisses n’est pas disponible avec les préférences actuelles."
        />
        <APageBody>
          <AForbiddenState message="Cette section n’est pas disponible avec les préférences actuelles de la société." />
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

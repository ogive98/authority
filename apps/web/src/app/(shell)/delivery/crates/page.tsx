"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AForbiddenState,
  AOverflowMenu,
  APageBody,
  AScreenHeader,
  ATabs,
} from "@/components/a";
import { CratesClientsPanel } from "@/components/delivery/crates-clients-panel";
import { CratesDockPanel } from "@/components/delivery/crates-dock-panel";
import { CratesHistoryPanel } from "@/components/delivery/crates-history-panel";
import { CratesMetricsPanel } from "@/components/delivery/crates-metrics-panel";
import { shouldHideDeliveryRoute } from "@/lib/ops-visibility";
import { usePrefsStore } from "@/stores/prefs-store";
import { useShellStore } from "@/stores/shell-store";

const TABS = [
  { id: "quai", label: "Quai du jour" },
  { id: "metrics", label: "Métriques" },
  { id: "clients", label: "Consignes clients" },
  { id: "history", label: "Historique" },
] as const;

type Tab = (typeof TABS)[number]["id"];

export default function DeliveryCratesPage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("quai");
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

  return (
    <>
      <AScreenHeader
        kicker="Logistique"
        title="Caisses"
        description="Feuille de quai du matin — caisses vides déposées et caisses pleines chargées, petit & grand format."
        more={
          <AOverflowMenu
            items={[
              {
                id: "rounds",
                label: "Tournées",
                onSelect: () => router.push("/delivery"),
              },
              {
                id: "prep-sheet",
                label: "Feuille préparateur",
                onSelect: () => router.push("/delivery/preparation"),
              },
              {
                id: "control-sheet",
                label: "Feuille contrôleur",
                onSelect: () => router.push("/delivery/control"),
              },
            ]}
          />
        }
      />
      <APageBody>
        <ATabs
          items={TABS}
          value={tab}
          onValueChange={(next) => setTab(next as Tab)}
          ariaLabel="Sections des caisses"
        />
        {tab === "quai" ? <CratesDockPanel /> : null}
        {tab === "metrics" ? <CratesMetricsPanel /> : null}
        {tab === "clients" ? <CratesClientsPanel /> : null}
        {tab === "history" ? <CratesHistoryPanel /> : null}
      </APageBody>
    </>
  );
}

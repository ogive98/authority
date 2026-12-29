"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
type DockFocus = "validate" | "driver";

function readDockFocus(params: URLSearchParams): DockFocus | null {
  const focus = params.get("focus");
  return focus === "validate" || focus === "driver" ? focus : null;
}

export default function DeliveryCratesPage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("quai");
  const [dockFocus, setDockFocus] = useState<DockFocus | null>(null);

  useEffect(() => {
    // AUTHORITY X quick entries land here with ?tab= and ?focus=.
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("tab");
    if (requested && TABS.some((item) => item.id === requested)) {
      setTab(requested as Tab);
    }
    setDockFocus(readDockFocus(params));
  }, []);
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
      <div data-constitution="" className="flex min-h-full flex-col">
        <AScreenHeader
          kicker="Logistique"
          title="Caisses & carburant"
          description="Le suivi des caisses n’est pas disponible avec les préférences actuelles."
        />
        <APageBody>
          <AForbiddenState message="Cette section n’est pas disponible avec les préférences actuelles de la société." />
        </APageBody>
      </div>
    );
  }

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Logistique"
        title="Caisses & carburant"
        description="Feuille de quai du matin — caisses vides déposées et caisses pleines chargées, petit & grand format. Le carburant saisi devient un plein Flotte facturé."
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
        {tab === "quai" ? <CratesDockPanel focus={dockFocus} /> : null}
        {tab === "metrics" ? <CratesMetricsPanel /> : null}
        {tab === "clients" ? <CratesClientsPanel /> : null}
        {tab === "history" ? <CratesHistoryPanel /> : null}
      </APageBody>
    </div>
  );
}

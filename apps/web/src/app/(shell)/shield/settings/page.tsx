import Link from "next/link";
import { APageBody, AScreenHeader } from "@/components/a";
import { ShieldSettingsPanel } from "@/components/shield/shield-settings-panel";

export default function ShieldSettingsPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="AUTHORITY SHIELD"
        title="Paramètres SHIELD"
        description="Politique de protection, keyring, planification des sauvegardes et seuils de surveillance."
        more={
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/shield/health"
              className="text-[length:var(--a-text-sm)] text-a-accent hover:underline"
            >
              État logiciel
            </Link>
            <Link
              href="/shield"
              className="text-[length:var(--a-text-sm)] text-a-accent hover:underline"
            >
              Tableau de bord
            </Link>
          </div>
        }
      />
      <APageBody>
        <ShieldSettingsPanel />
      </APageBody>
    </div>
  );
}

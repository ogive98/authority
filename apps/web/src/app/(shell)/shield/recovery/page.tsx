import Link from "next/link";
import { APageBody, AScreenHeader } from "@/components/a";
import { ShieldRecoveryPanel } from "@/components/shield/shield-recovery-panel";

export default function ShieldRecoveryPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="AUTHORITY SHIELD"
        title="Tests de récupération"
        description="Répétition de restauration non destructive sur les sauvegardes vérifiées, historique et seuils de fraîcheur."
        actions={
          <Link
            href="/backup"
            className="text-[length:var(--a-text-sm)] text-a-accent hover:underline"
          >
            Sauvegardes
          </Link>
        }
      />
      <APageBody>
        <ShieldRecoveryPanel />
      </APageBody>
    </div>
  );
}

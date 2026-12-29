import Link from "next/link";
import { APageBody, AScreenHeader } from "@/components/a";
import { ShieldAuditPanel } from "@/components/shield/shield-audit-panel";

export default function ShieldAuditPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="AUTHORITY SHIELD"
        title="Intégrité forensique"
        description="Chaîne de hachage du journal d’audit, vérification complète et checkpoints signés Ed25519."
        actions={
          <Link
            href="/shield/keys"
            className="text-[length:var(--a-text-sm)] text-a-accent hover:underline"
          >
            Clés & sessions
          </Link>
        }
      />
      <APageBody>
        <ShieldAuditPanel />
      </APageBody>
    </div>
  );
}

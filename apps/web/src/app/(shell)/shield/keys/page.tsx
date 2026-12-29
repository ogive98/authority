import { APageBody, AScreenHeader } from "@/components/a";
import { ShieldKeysPanel } from "@/components/shield/shield-keys-panel";

export default function ShieldKeysPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="AUTHORITY SHIELD"
        title="Clés & sessions"
        description="Rotation des clés, clé de récupération, phrase admin et sessions de déverrouillage du keyring."
      />
      <APageBody>
        <ShieldKeysPanel />
      </APageBody>
    </div>
  );
}

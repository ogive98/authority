"use client";

import { APageBody, AScreenHeader } from "@/components/a";
import { ShieldProtectionPanel } from "@/components/shield/shield-protection-panel";
import { ShieldVaultPanel } from "@/components/shield/shield-vault-panel";

export default function ShieldVaultPage() {
  return (
    <>
      <AScreenHeader
        kicker="AUTHORITY SHIELD"
        title="Coffre chiffré"
        description="Conteneurs .authvault AES-256-GCM, DEK par fichier, keyring Argon2id et signatures Ed25519. Accès et téléchargements journalisés."
      />
      <APageBody>
        <ShieldProtectionPanel />
        <ShieldVaultPanel />
      </APageBody>
    </>
  );
}

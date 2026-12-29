"use client";

import Link from "next/link";
import { APageBody, AScreenHeader } from "@/components/a";
import { ShieldProtectionPanel } from "@/components/shield/shield-protection-panel";
import { ShieldVaultPanel } from "@/components/shield/shield-vault-panel";

export default function ShieldVaultPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="AUTHORITY SHIELD"
        title="Coffre chiffré"
        description="Conteneurs .authvault AES-256-GCM, DEK par fichier, keyring Argon2id et signatures Ed25519. Accès et téléchargements journalisés."
        actions={
          <Link
            href="/shield/keys"
            className="inline-flex h-8 items-center rounded-[var(--a-radius-sm)] border border-a-surface-4 px-3 text-[length:var(--a-text-xs)] text-a-fg-muted hover:text-a-fg"
          >
            Clés & sessions
          </Link>
        }
      />
      <APageBody>
        <ShieldProtectionPanel />
        <ShieldVaultPanel />
      </APageBody>
    </div>
  );
}

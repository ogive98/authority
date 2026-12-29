"use client";

import Link from "next/link";
import { APageBody, AScreenHeader } from "@/components/a";
import { BackupWorkspace } from "@/components/backup/backup-workspace";
import { useUiT } from "@/lib/i18n/route-labels";

export default function BackupPage() {
  const { t } = useUiT();
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Backup & Recovery"
        title="Sauvegardes"
        description={t(
          "Politiques et artefacts AUTHORITY — manifeste, dump installable, rétention. Restore cluster bloqué ; apply logique société (D307).",
        )}
        more={
          <Link
            href="/shield/recovery"
            className="text-[length:var(--a-text-sm)] text-a-accent hover:underline"
          >
            Tests de récupération
          </Link>
        }
      />
      <APageBody>
        <BackupWorkspace />
      </APageBody>
    </div>
  );
}

"use client";

import Link from "next/link";
import { APageBody, AScreenHeader } from "@/components/a";
import { CashDisbursementsTab } from "../cash-disbursements-tab";

export default function CashDisbursementsPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Caisse · Encaissements"
        title="Décaissements"
        description="Règlements fournisseurs, salaires, avances et dépenses — page indépendante de la caisse."
        primary={
          <Link
            href="/cash"
            className="a-action-quiet inline-flex h-8 items-center px-3 text-[length:var(--a-text-xs)] font-medium"
          >
            Encaissements
          </Link>
        }
      />
      <APageBody>
        <CashDisbursementsTab />
      </APageBody>
    </div>
  );
}

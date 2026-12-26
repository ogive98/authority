"use client";

import { AlertTriangle, CheckCircle2, Minus } from "lucide-react";
import { ABadge, AConfirmDialog, type AOverflowItem } from "@/components/a";
import { useUiT } from "@/lib/i18n/route-labels";
import { patchLotStatus, type InventoryLot } from "@/lib/inventory";

export type LotStatus = InventoryLot["status"];

export type LotStatusRequest = { lot: InventoryLot; status: LotStatus };

export function lotStatusTone(
  status: LotStatus,
): "success" | "warning" | "neutral" {
  if (status === "OPEN") return "success";
  if (status === "QUARANTINE") return "warning";
  return "neutral";
}

export function lotStatusLabel(status: LotStatus): string {
  if (status === "OPEN") return "Ouvert";
  if (status === "QUARANTINE") return "Quarantaine";
  return "Clos";
}

/** Statut = couleur + icône + libellé (Constitution, jamais la couleur seule). */
export function LotStatusBadge({ status }: { status: LotStatus }) {
  const { t } = useUiT();
  const Icon =
    status === "OPEN"
      ? CheckCircle2
      : status === "QUARANTINE"
        ? AlertTriangle
        : Minus;
  return (
    <ABadge tone={lotStatusTone(status)} icon={<Icon />}>
      {t(lotStatusLabel(status))}
    </ABadge>
  );
}

export function lotStatusItems(
  lot: InventoryLot,
  t: (fr: string) => string,
  onRequest: (request: LotStatusRequest) => void,
): AOverflowItem[] {
  return [
    lot.status === "QUARANTINE"
      ? {
          id: "open",
          label: t("Rouvrir"),
          onSelect: () => onRequest({ lot, status: "OPEN" }),
        }
      : {
          id: "quarantine",
          label: t("Mettre en quarantaine"),
          onSelect: () => onRequest({ lot, status: "QUARANTINE" }),
        },
    {
      id: "close",
      label: t("Clôturer"),
      disabled: lot.status === "CLOSED",
      onSelect: () => onRequest({ lot, status: "CLOSED" }),
    },
  ];
}

export function LotStatusConfirm({
  request,
  onClose,
  onChanged,
  onError,
}: {
  request: LotStatusRequest | null;
  onClose: () => void;
  onChanged: (lot: InventoryLot) => void;
  onError: (message: string) => void;
}) {
  const { t } = useUiT();
  return (
    <AConfirmDialog
      open={request != null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      risk="stock"
      consequence={
        request
          ? `${t("Lot")} ${request.lot.lotCode} → ${t(lotStatusLabel(request.status))}. ${t(
              "Le statut du lot change pour toute la société.",
            )}`
          : ""
      }
      onConfirm={async () => {
        if (!request) return;
        const res = await patchLotStatus(request.lot.id, request.status);
        if (!res.ok) {
          onError(res.message);
          return;
        }
        onChanged(res.data);
      }}
    />
  );
}
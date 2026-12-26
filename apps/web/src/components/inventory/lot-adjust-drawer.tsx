"use client";

import { useEffect, useState } from "react";
import {
  AButton,
  AConfirmDialog,
  ADrawer,
  AField,
  AInput,
  AStatusBanner,
} from "@/components/a";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal } from "@/lib/i18n/format";
import { useUiT } from "@/lib/i18n/route-labels";
import { adjustLot, type InventoryLot } from "@/lib/inventory";

/**
 * Ajustement d'un lot : saisie courte dans un tiroir (la liste reste derrière),
 * puis confirmation « impact stock » avant l'écriture.
 */
export function LotAdjustDrawer({
  lot,
  onClose,
  onAdjusted,
  onError,
}: {
  lot: InventoryLot | null;
  onClose: () => void;
  onAdjusted: (lot: InventoryLot) => void;
  onError: (message: string) => void;
}) {
  const { t } = useUiT();
  const locale = useIntlLocale();
  const lotId = lot?.id;
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ delta: number; reason: string } | null>(
    null,
  );

  useEffect(() => {
    setQty("");
    setReason("");
    setError(null);
    setPending(null);
  }, [lotId]);

  function request() {
    const delta = Number(qty.replace(",", "."));
    if (!Number.isFinite(delta) || delta === 0) {
      setError("Saisissez un écart non nul, par exemple +10 ou -2,5.");
      return;
    }
    setError(null);
    setPending({ delta, reason: reason.trim() });
  }

  return (
    <>
      <ADrawer
        open={lot != null}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title="Ajuster le lot"
        description={lot?.lotCode}
        footer={
          <div className="flex justify-end gap-2">
            <AButton type="button" size="sm" variant="ghost" onClick={onClose}>
              Annuler
            </AButton>
            <AButton type="button" size="sm" onClick={request}>
              Valider
            </AButton>
          </div>
        }
      >
        <div className="space-y-4">
          <AField
            label="Écart de quantité"
            required
            hint="Positif = entrée, négatif = sortie. Le solde du SKU est mis à jour."
          >
            <AInput
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="+10 ou -2,5"
              inputMode="decimal"
              aria-invalid={error ? true : undefined}
              autoFocus
            />
          </AField>
          <AField label="Motif" hint="Repris dans l’historique des mouvements.">
            <AInput
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Inventaire tournant, casse, correction…"
            />
          </AField>
          {error ? <AStatusBanner tone="danger" title={error} /> : null}
        </div>
      </ADrawer>

      <AConfirmDialog
        open={pending != null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        risk="stock"
        consequence={
          lot && pending
            ? `${t("Lot")} ${lot.lotCode} · ${lot.productName ?? lot.productSku ?? ""} : ${
                pending.delta > 0 ? "+" : ""
              }${formatIntlDecimal(pending.delta, locale)} ${lot.productUom ?? "kg"}. ${t(
                "Le solde du SKU est mis à jour immédiatement.",
              )}`
            : ""
        }
        confirmLabel="Valider l’écart"
        onConfirm={async () => {
          if (!lot || !pending) return;
          const res = await adjustLot({
            lotId: lot.id,
            qtyDelta: pending.delta,
            reason: pending.reason || undefined,
          });
          if (!res.ok) {
            onError(res.message);
            return;
          }
          onAdjusted(res.data);
        }}
      />
    </>
  );
}
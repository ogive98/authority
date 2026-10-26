-- D343 — cycle de vie de la commande : livrée, facturée, comptabilisée.
ALTER TABLE "sal_order"
  ADD COLUMN "fulfilled_at" TIMESTAMPTZ(6),
  ADD COLUMN "invoiced_at" TIMESTAMPTZ(6),
  ADD COLUMN "accounted_at" TIMESTAMPTZ(6);

CREATE INDEX "sal_order_company_id_fulfilled_at_idx" ON "sal_order"("company_id", "fulfilled_at");
CREATE INDEX "sal_order_company_id_invoiced_at_idx" ON "sal_order"("company_id", "invoiced_at");
CREATE INDEX "sal_order_company_id_accounted_at_idx" ON "sal_order"("company_id", "accounted_at");

-- Backfill livraison : toutes les lignes soldées, date de la dernière livraison.
UPDATE "sal_order" o
SET "fulfilled_at" = s."completed_at"
FROM (
  SELECT sh."order_id", MAX(sh."completed_at") AS "completed_at"
  FROM "dlv_shipment" sh
  WHERE sh."status" = 'DELIVERED'
    AND sh."completed_at" IS NOT NULL
    AND sh."deleted_at" IS NULL
  GROUP BY sh."order_id"
) s
WHERE o."id" = s."order_id"
  AND EXISTS (
    SELECT 1 FROM "sal_order_line" l WHERE l."order_id" = o."id"
  )
  AND NOT EXISTS (
    SELECT 1 FROM "sal_order_line" l
    WHERE l."order_id" = o."id"
      AND (l."delivered_qty" IS NULL OR l."delivered_qty" < l."qty")
  );

-- Backfill facturation : première facture encore émise.
UPDATE "sal_order" o
SET "invoiced_at" = i."issued_at"
FROM (
  SELECT inv."sales_order_id",
         MIN(COALESCE(inv."issued_at", inv."updated_at")) AS "issued_at"
  FROM "fin_invoice" inv
  WHERE inv."status" = 'ISSUED'
    AND inv."deleted_at" IS NULL
    AND inv."sales_order_id" IS NOT NULL
  GROUP BY inv."sales_order_id"
) i
WHERE o."id" = i."sales_order_id";

-- Backfill comptabilité : écriture GL POSTED portant le marqueur invoice:<id>.
UPDATE "sal_order" o
SET "accounted_at" = j."posted_at"
FROM (
  SELECT inv."sales_order_id",
         MAX(COALESCE(e."posted_at", e."created_at")) AS "posted_at"
  FROM "fin_invoice" inv
  JOIN "acc_journal_entry" e
    ON e."company_id" = inv."company_id"
   AND e."deleted_at" IS NULL
   AND e."status" = 'POSTED'
   AND e."source_type" = 'fin_invoice'
   AND e."description" LIKE 'invoice:' || inv."id"::text || '%'
  WHERE inv."status" = 'ISSUED'
    AND inv."deleted_at" IS NULL
    AND inv."sales_order_id" IS NOT NULL
  GROUP BY inv."sales_order_id"
) j
WHERE o."id" = j."sales_order_id";

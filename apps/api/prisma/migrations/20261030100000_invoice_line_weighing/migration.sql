BEGIN;

ALTER TABLE "fin_invoice_line"
  ADD COLUMN "weighed_qty" DECIMAL(18,3),
  ADD COLUMN "weighed_at" TIMESTAMPTZ(6),
  ADD COLUMN "weighed_by_user_id" UUID,
  ADD CONSTRAINT "fin_invoice_line_weighing_check" CHECK (
    ("weighed_qty" IS NULL AND "weighed_at" IS NULL AND "weighed_by_user_id" IS NULL)
    OR ("weighed_qty" IS NOT NULL AND "weighed_qty" > 0
      AND "weighed_qty" <> 'NaN'::numeric
      AND "weighed_at" IS NOT NULL AND "weighed_by_user_id" IS NOT NULL)
  );

COMMIT;

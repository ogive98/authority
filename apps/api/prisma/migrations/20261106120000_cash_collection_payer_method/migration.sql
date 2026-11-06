-- Cash receipts can now be paid by a customer (directly or via a driver),
-- carry a payment method and documentary fields, and link the Finance payment
-- created on confirmation.

ALTER TABLE "csh_collection"
  ADD COLUMN "payer_type" TEXT NOT NULL DEFAULT 'DRIVER',
  ADD COLUMN "customer_id" UUID,
  ADD COLUMN "method" TEXT NOT NULL DEFAULT 'CASH',
  ADD COLUMN "reference" TEXT,
  ADD COLUMN "bank" TEXT,
  ADD COLUMN "due_date" TIMESTAMPTZ(6),
  ADD COLUMN "notes" TEXT,
  ADD COLUMN "fin_payment_id" UUID,
  ALTER COLUMN "driver_id" DROP NOT NULL;

CREATE UNIQUE INDEX "csh_collection_fin_payment_id_key"
  ON "csh_collection" ("fin_payment_id");

CREATE INDEX "csh_collection_company_id_customer_id_collected_at_idx"
  ON "csh_collection" ("company_id", "customer_id", "collected_at" DESC);

CREATE INDEX "csh_collection_company_id_driver_id_collected_at_idx"
  ON "csh_collection" ("company_id", "driver_id", "collected_at" DESC);

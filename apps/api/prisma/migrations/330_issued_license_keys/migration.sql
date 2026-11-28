-- Expansive: registry of licence keys issued from the Control Center.

CREATE TABLE IF NOT EXISTS "lic_issued_key" (
  "id" UUID NOT NULL,
  "plan" TEXT NOT NULL,
  "payload_json" JSONB NOT NULL,
  "signature" TEXT NOT NULL,
  "max_sites" INTEGER NOT NULL,
  "max_users" INTEGER NOT NULL,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ISSUED',
  "customer_name" TEXT NOT NULL,
  "customer_email" TEXT,
  "price_cents" INTEGER,
  "currency" TEXT NOT NULL DEFAULT 'TND',
  "note" TEXT,
  "issued_by_user_id" UUID NOT NULL,
  "sold_at" TIMESTAMPTZ(6),
  "revoked_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lic_issued_key_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "lic_issued_key_status_created_at_idx"
  ON "lic_issued_key" ("status", "created_at" DESC);
-- Visual label editor v2: binary images for image elements.
CREATE TABLE IF NOT EXISTS "lbl_template_asset" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "template_id" UUID NOT NULL,
  "mime" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "data" BYTEA NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lbl_template_asset_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "lbl_template_asset_company_id_template_id_idx"
  ON "lbl_template_asset" ("company_id", "template_id");

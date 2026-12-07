-- Sceaux documentaires : un enregistrement par document émis (QR + UID + empreinte).
CREATE TABLE "doc_seal" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "doc_number" TEXT NOT NULL,
    "doc_type" TEXT NOT NULL,
    "module_ref" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'PUBLIC',
    "status" TEXT NOT NULL DEFAULT 'VALID',
    "pdf_sha256" TEXT,
    "signature" TEXT NOT NULL,
    "prev_seal_hash" TEXT NOT NULL DEFAULT '',
    "seal_hash" TEXT NOT NULL DEFAULT '',
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    "issued_by_user_id" UUID,
    "voided_at" TIMESTAMPTZ(6),
    "voided_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),

    CONSTRAINT "doc_seal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "doc_seal_company_id_doc_number_key" ON "doc_seal"("company_id", "doc_number");
CREATE INDEX "doc_seal_company_id_doc_type_idx" ON "doc_seal"("company_id", "doc_type");
CREATE INDEX "doc_seal_company_id_status_idx" ON "doc_seal"("company_id", "status");
CREATE INDEX "doc_seal_company_id_pdf_sha256_idx" ON "doc_seal"("company_id", "pdf_sha256");

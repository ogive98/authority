-- Additive only: one immutable artifact per generated PDF.
CREATE TABLE "doc_seal_artifact" (
    "id" UUID NOT NULL,
    "seal_id" UUID NOT NULL,
    "pdf_sha256" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'PUBLIC',
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issued_by_user_id" UUID,
    CONSTRAINT "doc_seal_artifact_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "doc_seal_artifact_pdf_sha256_idx" ON "doc_seal_artifact"("pdf_sha256");
CREATE INDEX "doc_seal_artifact_seal_id_idx" ON "doc_seal_artifact"("seal_id");

ALTER TABLE "doc_seal_artifact" ADD CONSTRAINT "doc_seal_artifact_seal_id_fkey"
    FOREIGN KEY ("seal_id") REFERENCES "doc_seal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Reuse legacy seal UUIDs without changing their chain; lost reprint hashes cannot be reconstructed.
INSERT INTO "doc_seal_artifact" ("id", "seal_id", "pdf_sha256", "visibility", "issued_at", "issued_by_user_id")
SELECT "id", "id", "pdf_sha256", "visibility", "issued_at", "issued_by_user_id"
FROM "doc_seal"
WHERE "pdf_sha256" IS NOT NULL AND "pdf_sha256" <> '';

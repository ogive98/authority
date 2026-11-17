-- SHIELD vault keyring (Lot 1): KEK/DEK envelope, .authvault metadata and signatures.

-- CreateEnum
CREATE TYPE "ShdKeyKind" AS ENUM ('KEK', 'SIGNING', 'RECOVERY');

-- CreateEnum
CREATE TYPE "ShdKeyStatus" AS ENUM ('ACTIVE', 'RETIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "ShdVaultStatus" AS ENUM ('ENCRYPTED', 'VERIFIED', 'FAILED');

-- CreateTable
CREATE TABLE "shd_keyring" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "kdf" TEXT NOT NULL DEFAULT 'argon2id',
    "kdf_salt" TEXT NOT NULL,
    "kdf_params" JSONB NOT NULL DEFAULT '{}',
    "current_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "shd_keyring_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shd_key" (
    "id" UUID NOT NULL,
    "keyring_id" UUID NOT NULL,
    "kind" "ShdKeyKind" NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "ShdKeyStatus" NOT NULL DEFAULT 'ACTIVE',
    "algorithm" TEXT NOT NULL,
    "public_key" TEXT,
    "wrapped_key" TEXT NOT NULL,
    "wrap_iv" TEXT NOT NULL,
    "wrap_tag" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retired_at" TIMESTAMPTZ(6),

    CONSTRAINT "shd_key_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shd_vault_item" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "core_file_id" UUID NOT NULL,
    "document_id" UUID,
    "category" TEXT NOT NULL DEFAULT 'DOCUMENT',
    "format_version" INTEGER NOT NULL DEFAULT 1,
    "status" "ShdVaultStatus" NOT NULL DEFAULT 'ENCRYPTED',
    "signature_key_id" UUID,
    "plaintext_sha256" TEXT NOT NULL,
    "ciphertext_sha384" TEXT NOT NULL,
    "plaintext_size" BIGINT NOT NULL,
    "ciphertext_size" BIGINT NOT NULL,
    "signature" TEXT,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "shd_vault_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shd_file_key" (
    "id" UUID NOT NULL,
    "vault_item_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "key_id" UUID NOT NULL,
    "wrapped_dek" TEXT NOT NULL,
    "wrap_iv" TEXT NOT NULL,
    "wrap_tag" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shd_file_key_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shd_keyring_company_id_key" ON "shd_keyring"("company_id");

-- CreateIndex
CREATE INDEX "shd_key_keyring_id_kind_status_idx" ON "shd_key"("keyring_id", "kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "shd_key_keyring_id_kind_version_key" ON "shd_key"("keyring_id", "kind", "version");

-- CreateIndex
CREATE INDEX "shd_vault_item_company_id_created_at_idx" ON "shd_vault_item"("company_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "shd_vault_item_company_id_category_status_idx" ON "shd_vault_item"("company_id", "category", "status");

-- CreateIndex
CREATE UNIQUE INDEX "shd_vault_item_company_id_core_file_id_key" ON "shd_vault_item"("company_id", "core_file_id");

-- CreateIndex
CREATE UNIQUE INDEX "shd_file_key_vault_item_id_key" ON "shd_file_key"("vault_item_id");

-- CreateIndex
CREATE INDEX "shd_file_key_company_id_idx" ON "shd_file_key"("company_id");

-- CreateIndex
CREATE INDEX "shd_file_key_key_id_idx" ON "shd_file_key"("key_id");

-- AddForeignKey
ALTER TABLE "shd_key" ADD CONSTRAINT "shd_key_keyring_id_fkey" FOREIGN KEY ("keyring_id") REFERENCES "shd_keyring"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shd_vault_item" ADD CONSTRAINT "shd_vault_item_signature_key_id_fkey" FOREIGN KEY ("signature_key_id") REFERENCES "shd_key"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shd_file_key" ADD CONSTRAINT "shd_file_key_vault_item_id_fkey" FOREIGN KEY ("vault_item_id") REFERENCES "shd_vault_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shd_file_key" ADD CONSTRAINT "shd_file_key_key_id_fkey" FOREIGN KEY ("key_id") REFERENCES "shd_key"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

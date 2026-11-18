-- SHIELD protection modes (Phase 2 §4.2): company policy for automatic document encryption.

-- CreateEnum
CREATE TYPE "ShdProtectionMode" AS ENUM ('MANUAL', 'AUTO', 'HYBRID');

-- CreateTable
CREATE TABLE "shd_protection_policy" (
    "company_id" UUID NOT NULL,
    "mode" "ShdProtectionMode" NOT NULL DEFAULT 'MANUAL',
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "shd_protection_policy_pkey" PRIMARY KEY ("company_id")
);

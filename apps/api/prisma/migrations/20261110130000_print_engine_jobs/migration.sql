-- D354 — Print Engine: rendered label jobs + paired print agents.
-- Additive only; ZPL templates keep kind = 'ZPL' and an empty html.

-- CreateEnum
CREATE TYPE "PrintJobStatus" AS ENUM ('QUEUED', 'CLAIMED', 'PRINTED', 'FAILED');

-- AlterTable
ALTER TABLE "lbl_template" ADD COLUMN     "html" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'ZPL',
ADD COLUMN     "product_id" UUID;

-- CreateTable
CREATE TABLE "print_job" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "lot_id" UUID,
    "status" "PrintJobStatus" NOT NULL DEFAULT 'QUEUED',
    "copies" INTEGER NOT NULL DEFAULT 1,
    "printer_name" TEXT,
    "agent_id" UUID,
    "idempotency_key" TEXT NOT NULL,
    "reprint_of_id" UUID,
    "html" TEXT NOT NULL,
    "payload_json" JSONB,
    "width_mm" INTEGER NOT NULL,
    "height_mm" INTEGER NOT NULL,
    "error" TEXT,
    "claimed_at" TIMESTAMPTZ(6),
    "printed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "print_job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "print_agent" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "hostname" TEXT NOT NULL,
    "printers_json" JSONB,
    "status" TEXT NOT NULL DEFAULT 'OFFLINE',
    "app_version" TEXT,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "print_agent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "print_job_company_id_created_at_idx" ON "print_job"("company_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "print_job_company_id_status_created_at_idx" ON "print_job"("company_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "print_job_agent_id_status_idx" ON "print_job"("agent_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "print_job_company_id_idempotency_key_key" ON "print_job"("company_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "print_agent_company_id_status_idx" ON "print_agent"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "print_agent_company_id_device_id_key" ON "print_agent"("company_id", "device_id");

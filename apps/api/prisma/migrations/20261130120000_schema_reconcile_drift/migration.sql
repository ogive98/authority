-- Rattrapage de dérive : objets créés hors migrations (db push) puis harmonisation du schéma.
-- Toutes les instructions sont idempotentes : la migration est rejouable sur une base existante.

-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "DlvCrateSheetStatus" AS ENUM ('DRAFT', 'VALIDATED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "DlvCrateSheetSource" AS ENUM ('OPERATOR', 'PORTAL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "HrPpeCategory" AS ENUM ('CLOTHING', 'FOOTWEAR', 'HELMET', 'GLOVES', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "HrPpeIssueStatus" AS ENUM ('ISSUED', 'RETURNED', 'LOST');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "HrAdvanceStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'DISBURSED', 'CLOSED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "HrAdvanceInstallmentStatus" AS ENUM ('PENDING', 'DEDUCTED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AlterEnum
ALTER TYPE "TaxKind" ADD VALUE IF NOT EXISTS 'PRODUCT_SUPPLEMENT';

-- DropIndex
DROP INDEX IF EXISTS "tax_withholding_company_id_tej_export_id_idx";

-- DropIndex
DROP INDEX IF EXISTS "thunder_job_status_heartbeat_at_idx";

-- AlterTable
ALTER TABLE "atm_profile" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "atm_run_log" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "att_rh_event" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "aud_chain_head" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "core_outbox_dlq" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "cus_address" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "flt_fuel_card" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "flt_vehicle_reading" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "hr_bulletin" ADD COLUMN IF NOT EXISTS "advance_deduction" DECIMAL(18,3) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "net_paid" DECIMAL(18,3);

-- AlterTable
ALTER TABLE "lic_issued_key" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "ptl_payment_declaration" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "tax_withholding" ALTER COLUMN "id" DROP DEFAULT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "dlv_crate_sheet" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "employee_id" UUID NOT NULL,
    "employee_name" TEXT NOT NULL,
    "employee_matricule" TEXT NOT NULL,
    "round_id" UUID,
    "round_label" TEXT,
    "status" "DlvCrateSheetStatus" NOT NULL DEFAULT 'DRAFT',
    "source" "DlvCrateSheetSource" NOT NULL DEFAULT 'OPERATOR',
    "small_deposited" INTEGER NOT NULL DEFAULT 0,
    "small_loaded" INTEGER NOT NULL DEFAULT 0,
    "large_deposited" INTEGER NOT NULL DEFAULT 0,
    "large_loaded" INTEGER NOT NULL DEFAULT 0,
    "km_driven" INTEGER,
    "fuel_liters" DECIMAL(10,3),
    "fuel_amount" DECIMAL(18,3),
    "vehicle_id" UUID,
    "vehicle_plate" TEXT,
    "fuel_log_id" UUID,
    "portal_submitted_at" TIMESTAMPTZ(6),
    "small_ref_deposited" INTEGER NOT NULL DEFAULT 0,
    "large_ref_deposited" INTEGER NOT NULL DEFAULT 0,
    "small_ref_loaded" INTEGER NOT NULL DEFAULT 0,
    "large_ref_loaded" INTEGER NOT NULL DEFAULT 0,
    "reference_date" DATE,
    "notes" TEXT,
    "validated_at" TIMESTAMPTZ(6),
    "validated_by_user_id" UUID,
    "created_by_user_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "dlv_crate_sheet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "dlv_crate_client_entry" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "customer_id" UUID NOT NULL,
    "employee_id" UUID,
    "small_delivered" INTEGER NOT NULL DEFAULT 0,
    "small_returned" INTEGER NOT NULL DEFAULT 0,
    "large_delivered" INTEGER NOT NULL DEFAULT 0,
    "large_returned" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "dlv_crate_client_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "tax_product_supplement" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "calc_method" "TaxCalcMethod" NOT NULL DEFAULT 'FIXED',
    "value" INTEGER NOT NULL,
    "unit" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "tax_product_supplement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "tax_supplement_product" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "supplement_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,

    CONSTRAINT "tax_supplement_product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "tax_supplement_customer" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "supplement_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,

    CONSTRAINT "tax_supplement_customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "hr_ppe_item" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "HrPpeCategory" NOT NULL DEFAULT 'OTHER',
    "size" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'UNITE',
    "on_hand" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "min_qty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(18,3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "hr_ppe_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "hr_ppe_receipt" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "received_at" DATE NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "created_by_user_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "hr_ppe_receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "hr_ppe_issue" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "issued_at" DATE NOT NULL,
    "condition" TEXT NOT NULL DEFAULT 'NEW',
    "status" "HrPpeIssueStatus" NOT NULL DEFAULT 'ISSUED',
    "returned_at" DATE,
    "return_condition" TEXT,
    "acknowledged_at" TIMESTAMPTZ(6),
    "acknowledged_by_name" TEXT,
    "discharge_document_id" UUID,
    "unit_cost" DECIMAL(18,3),
    "gl_entry_id" UUID,
    "gl_entry_number" TEXT,
    "gl_skip_reason" TEXT,
    "notes" TEXT,
    "created_by_user_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "hr_ppe_issue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "hr_advance" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "employee_id" UUID NOT NULL,
    "amount" DECIMAL(18,3) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "installments_count" INTEGER NOT NULL,
    "first_due_ym" TEXT NOT NULL,
    "reason" TEXT,
    "notes" TEXT,
    "status" "HrAdvanceStatus" NOT NULL DEFAULT 'REQUESTED',
    "requested_by_user_id" UUID,
    "decided_by_user_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" TEXT,
    "disbursed_at" TIMESTAMPTZ(6),
    "disbursement_method" TEXT,
    "csh_disbursement_id" UUID,
    "fin_payment_id" UUID,
    "disbursement_gl_entry_id" UUID,
    "disbursed_by_user_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "hr_advance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "hr_advance_installment" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "advance_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "due_ym" TEXT NOT NULL,
    "amount" DECIMAL(18,3) NOT NULL,
    "status" "HrAdvanceInstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "bulletin_id" UUID,
    "deducted_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "hr_advance_installment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "dlv_crate_sheet_company_id_date_idx" ON "dlv_crate_sheet"("company_id", "date" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "dlv_crate_sheet_company_id_employee_id_date_idx" ON "dlv_crate_sheet"("company_id", "employee_id", "date" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "dlv_crate_sheet_company_id_vehicle_id_date_idx" ON "dlv_crate_sheet"("company_id", "vehicle_id", "date" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "dlv_crate_sheet_company_id_status_idx" ON "dlv_crate_sheet"("company_id", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "dlv_crate_sheet_company_id_source_status_idx" ON "dlv_crate_sheet"("company_id", "source", "status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "dlv_crate_sheet_company_id_date_employee_id_key" ON "dlv_crate_sheet"("company_id", "date", "employee_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "dlv_crate_client_entry_company_id_date_idx" ON "dlv_crate_client_entry"("company_id", "date" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "dlv_crate_client_entry_company_id_customer_id_idx" ON "dlv_crate_client_entry"("company_id", "customer_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "dlv_crate_client_entry_company_id_employee_id_date_idx" ON "dlv_crate_client_entry"("company_id", "employee_id", "date" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tax_product_supplement_company_id_active_idx" ON "tax_product_supplement"("company_id", "active");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tax_product_supplement_company_id_valid_from_idx" ON "tax_product_supplement"("company_id", "valid_from");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "tax_product_supplement_company_id_code_key" ON "tax_product_supplement"("company_id", "code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tax_supplement_product_company_id_product_id_idx" ON "tax_supplement_product"("company_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "tax_supplement_product_supplement_id_product_id_key" ON "tax_supplement_product"("supplement_id", "product_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tax_supplement_customer_company_id_customer_id_idx" ON "tax_supplement_customer"("company_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "tax_supplement_customer_supplement_id_customer_id_key" ON "tax_supplement_customer"("supplement_id", "customer_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_ppe_item_company_id_active_idx" ON "hr_ppe_item"("company_id", "active");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_ppe_item_company_id_category_idx" ON "hr_ppe_item"("company_id", "category");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_ppe_item_company_id_created_at_idx" ON "hr_ppe_item"("company_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "hr_ppe_item_company_id_code_key" ON "hr_ppe_item"("company_id", "code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_ppe_receipt_company_id_item_id_received_at_idx" ON "hr_ppe_receipt"("company_id", "item_id", "received_at" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_ppe_receipt_company_id_created_at_idx" ON "hr_ppe_receipt"("company_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_ppe_issue_company_id_employee_id_status_idx" ON "hr_ppe_issue"("company_id", "employee_id", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_ppe_issue_company_id_item_id_idx" ON "hr_ppe_issue"("company_id", "item_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_ppe_issue_company_id_issued_at_idx" ON "hr_ppe_issue"("company_id", "issued_at" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_ppe_issue_company_id_created_at_idx" ON "hr_ppe_issue"("company_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_advance_company_id_status_idx" ON "hr_advance"("company_id", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_advance_company_id_employee_id_status_idx" ON "hr_advance"("company_id", "employee_id", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_advance_company_id_created_at_idx" ON "hr_advance"("company_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "hr_advance_company_id_number_key" ON "hr_advance"("company_id", "number");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_advance_installment_company_id_due_ym_status_idx" ON "hr_advance_installment"("company_id", "due_ym", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_advance_installment_company_id_advance_id_idx" ON "hr_advance_installment"("company_id", "advance_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "hr_advance_installment_company_id_bulletin_id_idx" ON "hr_advance_installment"("company_id", "bulletin_id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "hr_advance_installment_advance_id_seq_key" ON "hr_advance_installment"("advance_id", "seq");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tax_withholding_company_id_ap_payment_id_idx" ON "tax_withholding"("company_id", "ap_payment_id");

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "dlv_crate_sheet" ADD CONSTRAINT "dlv_crate_sheet_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "hr_employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "dlv_crate_sheet" ADD CONSTRAINT "dlv_crate_sheet_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "dlv_round"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "dlv_crate_client_entry" ADD CONSTRAINT "dlv_crate_client_entry_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "cus_customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "dlv_crate_client_entry" ADD CONSTRAINT "dlv_crate_client_entry_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "hr_employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "tax_supplement_product" ADD CONSTRAINT "tax_supplement_product_supplement_id_fkey" FOREIGN KEY ("supplement_id") REFERENCES "tax_product_supplement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "tax_supplement_customer" ADD CONSTRAINT "tax_supplement_customer_supplement_id_fkey" FOREIGN KEY ("supplement_id") REFERENCES "tax_product_supplement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "hr_ppe_receipt" ADD CONSTRAINT "hr_ppe_receipt_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "hr_ppe_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "hr_ppe_issue" ADD CONSTRAINT "hr_ppe_issue_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "hr_employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "hr_ppe_issue" ADD CONSTRAINT "hr_ppe_issue_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "hr_ppe_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "hr_advance" ADD CONSTRAINT "hr_advance_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "hr_employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "hr_advance_installment" ADD CONSTRAINT "hr_advance_installment_advance_id_fkey" FOREIGN KEY ("advance_id") REFERENCES "hr_advance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "hr_advance_installment" ADD CONSTRAINT "hr_advance_installment_bulletin_id_fkey" FOREIGN KEY ("bulletin_id") REFERENCES "hr_bulletin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- RenameIndex
DO $$
BEGIN
  IF to_regclass('"fin_bank_statement_line_company_id_bank_account_id_line_date_id"') IS NOT NULL AND to_regclass('"fin_bank_statement_line_company_id_bank_account_id_line_dat_idx"') IS NULL THEN
    ALTER INDEX "fin_bank_statement_line_company_id_bank_account_id_line_date_id" RENAME TO "fin_bank_statement_line_company_id_bank_account_id_line_dat_idx";
  END IF;
END $$;

-- RenameIndex
DO $$
BEGIN
  IF to_regclass('"fin_dunning_draft_company_id_open_item_id_milestone_day_channel"') IS NOT NULL AND to_regclass('"fin_dunning_draft_company_id_open_item_id_milestone_day_cha_key"') IS NULL THEN
    ALTER INDEX "fin_dunning_draft_company_id_open_item_id_milestone_day_channel" RENAME TO "fin_dunning_draft_company_id_open_item_id_milestone_day_cha_key";
  END IF;
END $$;

-- RenameIndex
DO $$
BEGIN
  IF to_regclass('"flt_fuel_card_assignment_company_card_assigned_idx"') IS NOT NULL AND to_regclass('"flt_fuel_card_assignment_company_id_card_id_assigned_at_id_idx"') IS NULL THEN
    ALTER INDEX "flt_fuel_card_assignment_company_card_assigned_idx" RENAME TO "flt_fuel_card_assignment_company_id_card_id_assigned_at_id_idx";
  END IF;
END $$;

-- RenameIndex
DO $$
BEGIN
  IF to_regclass('"flt_fuel_card_assignment_company_employee_assigned_idx"') IS NOT NULL AND to_regclass('"flt_fuel_card_assignment_company_id_employee_id_assigned_at_idx"') IS NULL THEN
    ALTER INDEX "flt_fuel_card_assignment_company_employee_assigned_idx" RENAME TO "flt_fuel_card_assignment_company_id_employee_id_assigned_at_idx";
  END IF;
END $$;

-- RenameIndex
DO $$
BEGIN
  IF to_regclass('"flt_vehicle_reading_company_vehicle_read_on_idx"') IS NOT NULL AND to_regclass('"flt_vehicle_reading_company_id_vehicle_id_read_on_idx"') IS NULL THEN
    ALTER INDEX "flt_vehicle_reading_company_vehicle_read_on_idx" RENAME TO "flt_vehicle_reading_company_id_vehicle_id_read_on_idx";
  END IF;
END $$;



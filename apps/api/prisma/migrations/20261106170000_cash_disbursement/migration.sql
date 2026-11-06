-- CreateTable
CREATE TABLE "csh_disbursement" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'SUPPLIER',
    "payee_type" TEXT NOT NULL DEFAULT 'SUPPLIER',
    "supplier_id" UUID,
    "employee_id" UUID,
    "customer_id" UUID,
    "payee_name" TEXT NOT NULL,
    "ap_bill_id" UUID,
    "bulletin_id" UUID,
    "method" TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
    "reference" TEXT,
    "bank" TEXT,
    "due_date" TIMESTAMPTZ(6),
    "notes" TEXT,
    "amount" DECIMAL(18,3) NOT NULL,
    "paid_at" TIMESTAMPTZ(6) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "fin_payment_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "csh_disbursement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "csh_disbursement_fin_payment_id_key" ON "csh_disbursement"("fin_payment_id");

-- CreateIndex
CREATE INDEX "csh_disbursement_company_id_created_at_idx" ON "csh_disbursement"("company_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "csh_disbursement_company_id_supplier_id_paid_at_idx" ON "csh_disbursement"("company_id", "supplier_id", "paid_at" DESC);

-- CreateIndex
CREATE INDEX "csh_disbursement_company_id_employee_id_paid_at_idx" ON "csh_disbursement"("company_id", "employee_id", "paid_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "csh_disbursement_company_id_number_key" ON "csh_disbursement"("company_id", "number");


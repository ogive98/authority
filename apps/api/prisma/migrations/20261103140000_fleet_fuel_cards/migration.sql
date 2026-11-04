DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'FltFuelCardStatus') THEN
        CREATE TYPE "FltFuelCardStatus" AS ENUM ('ACTIVE', 'BLOCKED', 'ARCHIVED');
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "flt_fuel_card" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "provider" TEXT,
    "last4" VARCHAR(4) NOT NULL,
    "status" "FltFuelCardStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "flt_fuel_card_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "flt_fuel_card_last4_check" CHECK ("last4" ~ '^[0-9]{4}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS "flt_fuel_card_company_id_id_key"
    ON "flt_fuel_card"("company_id", "id");

CREATE UNIQUE INDEX IF NOT EXISTS "flt_fuel_card_company_id_label_key"
    ON "flt_fuel_card"("company_id", "label");

CREATE INDEX IF NOT EXISTS "flt_fuel_card_company_id_status_idx"
    ON "flt_fuel_card"("company_id", "status");

CREATE TABLE IF NOT EXISTS "flt_fuel_card_assignment" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "employee_name" TEXT NOT NULL,
    "employee_matricule" TEXT NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL,
    "released_at" TIMESTAMPTZ(6),
    "assigned_by_user_id" UUID NOT NULL,
    "released_by_user_id" UUID,

    CONSTRAINT "flt_fuel_card_assignment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "flt_fuel_card_assignment_company_card_assigned_idx"
    ON "flt_fuel_card_assignment"("company_id", "card_id", "assigned_at" DESC, "id" DESC);

CREATE INDEX IF NOT EXISTS "flt_fuel_card_assignment_company_employee_assigned_idx"
    ON "flt_fuel_card_assignment"("company_id", "employee_id", "assigned_at" DESC, "id" DESC);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'flt_fuel_card_assignment_company_id_card_id_fkey'
    ) THEN
        ALTER TABLE "flt_fuel_card_assignment"
            ADD CONSTRAINT "flt_fuel_card_assignment_company_id_card_id_fkey"
            FOREIGN KEY ("company_id", "card_id")
            REFERENCES "flt_fuel_card"("company_id", "id")
            ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'flt_fuel_card_assignment_company_id_employee_id_fkey'
    ) THEN
        ALTER TABLE "flt_fuel_card_assignment"
            ADD CONSTRAINT "flt_fuel_card_assignment_company_id_employee_id_fkey"
            FOREIGN KEY ("company_id", "employee_id")
            REFERENCES "hr_employee"("company_id", "id")
            ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

ALTER TABLE "flt_vehicle_log"
    ADD COLUMN IF NOT EXISTS "fuel_card_id" UUID,
    ADD COLUMN IF NOT EXISTS "fuel_station" TEXT,
    ADD COLUMN IF NOT EXISTS "vat_rate_pct" DECIMAL(5, 2),
    ADD COLUMN IF NOT EXISTS "ap_bill_id" UUID;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'flt_vehicle_log_vat_rate_check'
    ) THEN
        ALTER TABLE "flt_vehicle_log"
            ADD CONSTRAINT "flt_vehicle_log_vat_rate_check" CHECK (
                "vat_rate_pct" IS NULL OR ("vat_rate_pct" >= 0 AND "vat_rate_pct" <= 100)
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'flt_vehicle_log_company_id_fuel_card_id_fkey'
    ) THEN
        ALTER TABLE "flt_vehicle_log"
            ADD CONSTRAINT "flt_vehicle_log_company_id_fuel_card_id_fkey"
            FOREIGN KEY ("company_id", "fuel_card_id")
            REFERENCES "flt_fuel_card"("company_id", "id")
            ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "flt_vehicle_log_company_id_ap_bill_id_key"
    ON "flt_vehicle_log"("company_id", "ap_bill_id");

CREATE INDEX IF NOT EXISTS "flt_vehicle_log_company_id_fuel_card_id_occurred_at_idx"
    ON "flt_vehicle_log"("company_id", "fuel_card_id", "occurred_at" DESC);
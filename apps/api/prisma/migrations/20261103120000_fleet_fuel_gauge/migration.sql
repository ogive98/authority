DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'FltFuelType') THEN
        CREATE TYPE "FltFuelType" AS ENUM ('DIESEL', 'GASOLINE');
    END IF;
END $$;

ALTER TABLE "flt_vehicle"
    ADD COLUMN IF NOT EXISTS "tank_capacity_l" DECIMAL(8, 3),
    ADD COLUMN IF NOT EXISTS "consumption_ref_l100" DECIMAL(6, 3),
    ADD COLUMN IF NOT EXISTS "fuel_type" "FltFuelType",
    ADD COLUMN IF NOT EXISTS "gauge_calibration" JSONB,
    ADD COLUMN IF NOT EXISTS "reefer_consumption_lh" DECIMAL(6, 3),
    ADD COLUMN IF NOT EXISTS "reefer_hours_per_day" DECIMAL(5, 2),
    ADD COLUMN IF NOT EXISTS "fuel_alert_threshold_pct" INTEGER DEFAULT 20;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'flt_vehicle_fuel_fields_check'
    ) THEN
        ALTER TABLE "flt_vehicle"
            ADD CONSTRAINT "flt_vehicle_fuel_fields_check" CHECK (
                ("tank_capacity_l" IS NULL OR "tank_capacity_l" > 0)
                AND ("consumption_ref_l100" IS NULL OR "consumption_ref_l100" > 0)
                AND ("reefer_consumption_lh" IS NULL OR "reefer_consumption_lh" >= 0)
                AND ("reefer_hours_per_day" IS NULL OR ("reefer_hours_per_day" >= 0 AND "reefer_hours_per_day" <= 24))
                AND ("fuel_alert_threshold_pct" IS NULL OR ("fuel_alert_threshold_pct" >= 1 AND "fuel_alert_threshold_pct" <= 100))
            );
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "flt_vehicle_reading" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "read_on" DATE NOT NULL,
    "odometer_km" DECIMAL(18, 3) NOT NULL,
    "gauge_percent" INTEGER NOT NULL,
    "liters_in_tank" DECIMAL(10, 3),
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flt_vehicle_reading_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "flt_vehicle_reading_odometer_check" CHECK ("odometer_km" >= 0),
    CONSTRAINT "flt_vehicle_reading_gauge_check" CHECK ("gauge_percent" BETWEEN 0 AND 100),
    CONSTRAINT "flt_vehicle_reading_liters_check" CHECK ("liters_in_tank" IS NULL OR "liters_in_tank" >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS "flt_vehicle_reading_vehicle_id_read_on_key"
    ON "flt_vehicle_reading"("vehicle_id", "read_on");

CREATE INDEX IF NOT EXISTS "flt_vehicle_reading_company_id_read_on_idx"
    ON "flt_vehicle_reading"("company_id", "read_on" DESC);

CREATE INDEX IF NOT EXISTS "flt_vehicle_reading_company_vehicle_read_on_idx"
    ON "flt_vehicle_reading"("company_id", "vehicle_id", "read_on" DESC);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'flt_vehicle_reading_company_id_vehicle_id_fkey'
    ) THEN
        ALTER TABLE "flt_vehicle_reading"
            ADD CONSTRAINT "flt_vehicle_reading_company_id_vehicle_id_fkey"
            FOREIGN KEY ("company_id", "vehicle_id")
            REFERENCES "flt_vehicle"("company_id", "id")
            ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

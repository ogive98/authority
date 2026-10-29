CREATE TYPE "FltFuelFillType" AS ENUM ('FULL', 'PARTIAL');

ALTER TABLE "flt_vehicle_log"
ADD COLUMN "fuel_fill_type" "FltFuelFillType";

ALTER TABLE "flt_vehicle_log"
ADD CONSTRAINT "flt_vehicle_log_fuel_fill_type_kind_check"
CHECK ("fuel_fill_type" IS NULL OR "kind" = 'FUEL');

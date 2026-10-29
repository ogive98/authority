CREATE TYPE "FltFuelReviewStatus" AS ENUM ('PENDING');

ALTER TABLE "flt_vehicle_log"
    ADD COLUMN "fuel_review_status" "FltFuelReviewStatus",
    ADD COLUMN "created_by_user_id" UUID;

ALTER TABLE "flt_vehicle_log"
    ADD CONSTRAINT "flt_vehicle_log_fuel_review_status_check"
    CHECK (
        "fuel_review_status" IS NULL
        OR ("kind" = 'FUEL' AND "created_by_user_id" IS NOT NULL)
    );

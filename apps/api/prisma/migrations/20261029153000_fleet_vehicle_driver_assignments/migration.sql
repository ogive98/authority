BEGIN;

CREATE TABLE "flt_vehicle_driver_assignment" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "employee_name" TEXT NOT NULL,
    "employee_matricule" TEXT NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL,
    "released_at" TIMESTAMPTZ(6),
    "assigned_by_user_id" UUID NOT NULL,
    "released_by_user_id" UUID,

    CONSTRAINT "flt_vehicle_driver_assignment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "flt_vehicle_driver_assignment_release_check" CHECK (
        ("released_at" IS NULL AND "released_by_user_id" IS NULL)
        OR ("released_at" IS NOT NULL AND "released_by_user_id" IS NOT NULL AND "released_at" >= "assigned_at")
    )
);

CREATE INDEX "flt_vehicle_driver_assignment_company_id_vehicle_id_assigne_idx" ON "flt_vehicle_driver_assignment"("company_id", "vehicle_id", "assigned_at" DESC, "id" DESC);
CREATE INDEX "flt_vehicle_driver_assignment_company_id_employee_id_assign_idx" ON "flt_vehicle_driver_assignment"("company_id", "employee_id", "assigned_at" DESC, "id" DESC);

CREATE UNIQUE INDEX "flt_vehicle_driver_assignment_current_key" ON "flt_vehicle_driver_assignment"("company_id", "vehicle_id") WHERE "released_at" IS NULL;
CREATE UNIQUE INDEX "hr_employee_company_id_id_key" ON "hr_employee"("company_id", "id");
CREATE UNIQUE INDEX "flt_vehicle_company_id_id_key" ON "flt_vehicle"("company_id", "id");

ALTER TABLE "flt_vehicle_driver_assignment" ADD CONSTRAINT "flt_vehicle_driver_assignment_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "flt_vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "flt_vehicle_driver_assignment" ADD CONSTRAINT "flt_vehicle_driver_assignment_company_id_employee_id_fkey" FOREIGN KEY ("company_id", "employee_id") REFERENCES "hr_employee"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;

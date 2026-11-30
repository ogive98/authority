-- Print agent reliability + multi-printer routing.
-- Additive only: existing jobs keep attempts = 0 (first claim = attempt 1).

ALTER TABLE "print_job" ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "next_attempt_at" TIMESTAMPTZ(6);

CREATE INDEX IF NOT EXISTS "print_job_company_id_status_next_attempt_at_idx"
  ON "print_job"("company_id", "status", "next_attempt_at");

ALTER TABLE "print_agent" ADD COLUMN IF NOT EXISTS "name" TEXT,
ADD COLUMN IF NOT EXISTS "default_printer" TEXT,
ADD COLUMN IF NOT EXISTS "routes_json" JSONB;

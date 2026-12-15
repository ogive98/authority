ALTER TABLE "iam_user" ADD COLUMN IF NOT EXISTS "provisional_started_at" TIMESTAMPTZ(6);
ALTER TABLE "iam_user" ADD COLUMN IF NOT EXISTS "provisional_duration_ms" BIGINT;
ALTER TABLE "iam_user" ADD COLUMN IF NOT EXISTS "provisional_remaining_ms" BIGINT;
ALTER TABLE "iam_user" ADD COLUMN IF NOT EXISTS "provisional_last_tick_at" TIMESTAMPTZ(6);
ALTER TABLE "iam_user" ADD COLUMN IF NOT EXISTS "provisional_last_uptime_ms" BIGINT;

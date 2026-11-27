-- Expansive: provisional password flag + license source (SIGNED | DEMO).

ALTER TABLE "iam_user"
  ADD COLUMN IF NOT EXISTS "must_change_password" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "lic_current"
  ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'SIGNED';

ALTER TABLE "lic_history"
  ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'SIGNED';

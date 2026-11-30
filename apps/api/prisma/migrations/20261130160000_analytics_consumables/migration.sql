-- Configurable consumables list for analytics (paper, bleach, fuel…).
ALTER TABLE "org_company" ADD COLUMN IF NOT EXISTS "analytics_consumables" JSONB;

-- Portals (customer / employee) feature switches.
ALTER TABLE "org_company"
  ADD COLUMN IF NOT EXISTS "portal_settings" JSONB;

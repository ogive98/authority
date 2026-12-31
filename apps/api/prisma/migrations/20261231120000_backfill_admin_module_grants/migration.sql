-- Backfill admin role module grants missing from earlier role packs
-- (FORGE, analytics, BOM, costing hubs). Additive: existing grants stay intact.
INSERT INTO "iam_grant" (
  "id",
  "permission_key",
  "effect",
  "subject_type",
  "subject_id",
  "company_id",
  "status",
  "created_at",
  "updated_at"
)
SELECT
  gen_random_uuid(),
  p."permission_key",
  'ALLOW'::"IamGrantEffect",
  'ROLE'::"IamGrantSubject",
  'admin',
  c."id",
  'ACTIVE'::"IamLifecycleStatus",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "org_company" c
CROSS JOIN (VALUES
  ('forge.read'),
  ('forge.write'),
  ('forge.approve'),
  ('analytics.read'),
  ('bom.read'),
  ('bom.write'),
  ('bom.activate'),
  ('costing.read'),
  ('costing.run')
) AS p("permission_key")
WHERE NOT EXISTS (
  SELECT 1
  FROM "iam_grant" g
  WHERE g."company_id" = c."id"
    AND g."subject_type" = 'ROLE'::"IamGrantSubject"
    AND g."subject_id" = 'admin'
    AND g."permission_key" = p."permission_key"
    AND g."effect" = 'ALLOW'::"IamGrantEffect"
);

-- Backfill des modules du catalogue absents des seeds antérieurs : sans ligne
-- ModModuleState le registre les considère DISABLED et masque leur navigation.
-- Additif uniquement : les états existants (y compris DISABLED explicites) restent intacts.
INSERT INTO "mod_module_state" ("id", "company_id", "module_key", "status", "version", "created_at", "updated_at")
SELECT gen_random_uuid(), c."id", m."module_key", 'ENABLED'::"ModModuleStatus", 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "org_company" c
CROSS JOIN (VALUES
    ('audit'),
    ('bom'),
    ('cash'),
    ('costing'),
    ('haccp'),
    ('labels'),
    ('print'),
    ('procurement'),
    ('quality'),
    ('traceability')
) AS m("module_key")
ON CONFLICT ("company_id", "module_key") DO NOTHING;

-- Backfill complet du plan comptable et des journaux (idempotent).
-- Comptes SCE / NCT standards utilisés par les écritures Finance → GL.

INSERT INTO acc_account (id, company_id, code, name, type, active, version, created_at, updated_at)
SELECT gen_random_uuid(), c.id, a.code, a.name, a.type::"AccAccountType", true, 0, now(), now()
FROM org_company c
CROSS JOIN (VALUES
  ('12',   'Résultat de l''exercice',                  'EQUITY'),
  ('13',   'Résultats reportés',                       'EQUITY'),
  ('411',  'Clients',                                  'ASSET'),
  ('413',  'Clients — effets à recevoir',              'ASSET'),
  ('21',   'Immobilisations corporelles',              'ASSET'),
  ('28',   'Amortissements des immobilisations',       'ASSET'),
  ('31',   'Stocks',                                   'ASSET'),
  ('409',  'Fournisseurs débiteurs',                   'ASSET'),
  ('4366', 'TVA déductible',                           'ASSET'),
  ('512',  'Banque',                                   'ASSET'),
  ('53',   'Caisse',                                   'ASSET'),
  ('401',  'Fournisseurs',                             'LIABILITY'),
  ('421',  'Personnel — rémunérations dues',           'LIABILITY'),
  ('425',  'Personnel — avances et acomptes',          'ASSET'),
  ('4367', 'TVA collectée',                            'LIABILITY'),
  ('4368', 'État — autres impôts et taxes à payer',    'LIABILITY'),
  ('442',  'État — impôts retenus à la source',        'LIABILITY'),
  ('601',  'Achats',                                   'EXPENSE'),
  ('6037', 'Variation des stocks',                     'EXPENSE'),
  ('6063', 'Fournitures d''entretien et petit équipement', 'EXPENSE'),
  ('627',  'Services bancaires',                       'EXPENSE'),
  ('641',  'Charges de personnel',                     'EXPENSE'),
  ('681',  'Dotations aux amortissements',             'EXPENSE'),
  ('701',  'Ventes',                                   'REVENUE')
) AS a(code, name, type)
WHERE c.deleted_at IS NULL
ON CONFLICT (company_id, code) DO UPDATE
SET name = EXCLUDED.name,
    type = EXCLUDED.type,
    active = true,
    deleted_at = NULL,
    updated_at = now();

INSERT INTO acc_journal (id, company_id, code, name, active, version, created_at, updated_at)
SELECT gen_random_uuid(), c.id, j.code, j.name, true, 0, now(), now()
FROM org_company c
CROSS JOIN (VALUES
  ('VEN', 'Journal des ventes'),
  ('BQ',  'Journal de banque'),
  ('CAI', 'Journal de caisse'),
  ('ACH', 'Journal des achats'),
  ('AN',  'Journal des à-nouveaux'),
  ('OD',  'Journal des opérations diverses'),
  ('SAL', 'Journal de paie')
) AS j(code, name)
WHERE c.deleted_at IS NULL
ON CONFLICT (company_id, code) DO UPDATE
SET name = EXCLUDED.name,
    active = true,
    deleted_at = NULL,
    updated_at = now();

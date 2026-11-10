-- Suivi caisses livraison — feuilles de quai (par livreur/jour) et consignes clients.
-- Idempotent : peut être rejoué sans perte de données.

DO $$ BEGIN
  CREATE TYPE "DlvCrateSheetStatus" AS ENUM ('DRAFT', 'VALIDATED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "DlvCrateSheetSource" AS ENUM ('OPERATOR', 'PORTAL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS dlv_crate_sheet (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id             uuid NOT NULL,
  date                   date NOT NULL,
  employee_id            uuid NOT NULL,
  employee_name          text NOT NULL,
  employee_matricule     text NOT NULL,
  round_id               uuid,
  round_label            text,
  status                 "DlvCrateSheetStatus" NOT NULL DEFAULT 'DRAFT',
  small_deposited        integer NOT NULL DEFAULT 0,
  small_loaded           integer NOT NULL DEFAULT 0,
  large_deposited        integer NOT NULL DEFAULT 0,
  large_loaded           integer NOT NULL DEFAULT 0,
  small_ref_deposited    integer NOT NULL DEFAULT 0,
  large_ref_deposited    integer NOT NULL DEFAULT 0,
  small_ref_loaded       integer NOT NULL DEFAULT 0,
  large_ref_loaded       integer NOT NULL DEFAULT 0,
  reference_date         date,
  notes                  text,
  validated_at           timestamptz(6),
  validated_by_user_id   uuid,
  created_by_user_id     uuid NOT NULL,
  version                integer NOT NULL DEFAULT 0,
  created_at             timestamptz(6) NOT NULL DEFAULT now(),
  updated_at             timestamptz(6) NOT NULL DEFAULT now(),
  deleted_at             timestamptz(6),
  CONSTRAINT dlv_crate_sheet_company_id_date_employee_id_key
    UNIQUE (company_id, date, employee_id),
  CONSTRAINT dlv_crate_sheet_employee_id_fkey
    FOREIGN KEY (employee_id) REFERENCES hr_employee(id) ON DELETE RESTRICT,
  CONSTRAINT dlv_crate_sheet_round_id_fkey
    FOREIGN KEY (round_id) REFERENCES dlv_round(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS dlv_crate_sheet_company_id_date_idx
  ON dlv_crate_sheet (company_id, date DESC);

-- Colonne ajoutée après la première version (rejouable).
ALTER TABLE dlv_crate_sheet
  ADD COLUMN IF NOT EXISTS reference_date date;
ALTER TABLE dlv_crate_sheet
  ADD COLUMN IF NOT EXISTS source "DlvCrateSheetSource" NOT NULL DEFAULT 'OPERATOR';
ALTER TABLE dlv_crate_sheet
  ADD COLUMN IF NOT EXISTS km_driven integer;
ALTER TABLE dlv_crate_sheet
  ADD COLUMN IF NOT EXISTS fuel_liters numeric(10, 3);
ALTER TABLE dlv_crate_sheet
  ADD COLUMN IF NOT EXISTS fuel_amount numeric(18, 3);
ALTER TABLE dlv_crate_sheet
  ADD COLUMN IF NOT EXISTS portal_submitted_at timestamptz(6);
-- Liaison module Flotte : véhicule du jour, plaque figée, plein généré à la validation.
ALTER TABLE dlv_crate_sheet
  ADD COLUMN IF NOT EXISTS vehicle_id uuid;
ALTER TABLE dlv_crate_sheet
  ADD COLUMN IF NOT EXISTS vehicle_plate text;
ALTER TABLE dlv_crate_sheet
  ADD COLUMN IF NOT EXISTS fuel_log_id uuid;
CREATE INDEX IF NOT EXISTS dlv_crate_sheet_company_id_vehicle_id_date_idx
  ON dlv_crate_sheet (company_id, vehicle_id, date DESC);
CREATE INDEX IF NOT EXISTS dlv_crate_sheet_company_id_employee_id_date_idx
  ON dlv_crate_sheet (company_id, employee_id, date DESC);
CREATE INDEX IF NOT EXISTS dlv_crate_sheet_company_id_status_idx
  ON dlv_crate_sheet (company_id, status);
CREATE INDEX IF NOT EXISTS dlv_crate_sheet_company_id_source_status_idx
  ON dlv_crate_sheet (company_id, source, status);

CREATE TABLE IF NOT EXISTS dlv_crate_client_entry (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL,
  date            date NOT NULL,
  customer_id     uuid NOT NULL,
  small_delivered integer NOT NULL DEFAULT 0,
  small_returned  integer NOT NULL DEFAULT 0,
  large_delivered integer NOT NULL DEFAULT 0,
  large_returned  integer NOT NULL DEFAULT 0,
  notes           text,
  created_by_user_id uuid NOT NULL,
  version         integer NOT NULL DEFAULT 0,
  created_at      timestamptz(6) NOT NULL DEFAULT now(),
  updated_at      timestamptz(6) NOT NULL DEFAULT now(),
  deleted_at      timestamptz(6),
  CONSTRAINT dlv_crate_client_entry_customer_id_fkey
    FOREIGN KEY (customer_id) REFERENCES cus_customer(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS dlv_crate_client_entry_company_id_date_idx
  ON dlv_crate_client_entry (company_id, date DESC);
CREATE INDEX IF NOT EXISTS dlv_crate_client_entry_company_id_customer_id_idx
  ON dlv_crate_client_entry (company_id, customer_id);

ALTER TABLE dlv_crate_client_entry
  ADD COLUMN IF NOT EXISTS employee_id uuid;
DO $$ BEGIN
  ALTER TABLE dlv_crate_client_entry
    ADD CONSTRAINT dlv_crate_client_entry_employee_id_fkey
    FOREIGN KEY (employee_id) REFERENCES hr_employee(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
CREATE INDEX IF NOT EXISTS dlv_crate_client_entry_company_id_employee_id_date_idx
  ON dlv_crate_client_entry (company_id, employee_id, date DESC);

-- Prix unitaires des caisses (préférences société) — utilisés pour valoriser les écarts.
INSERT INTO set_def (id, key, value_type, default_json, description, is_pref_only, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'delivery.crates.small_price', 'string', '"0.000"', 'Prix unitaire caisse petit format (TND)', true, now(), now()),
  (gen_random_uuid(), 'delivery.crates.large_price', 'string', '"0.000"', 'Prix unitaire caisse grand format (TND)', true, now(), now())
ON CONFLICT (key) DO NOTHING;

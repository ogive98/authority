-- Avances sur salaire — demande, échéancier, décaissement, retenue automatique.
-- Idempotent : peut être rejoué sans perte de données.

DO $$ BEGIN
  CREATE TYPE "HrAdvanceStatus" AS ENUM
    ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'DISBURSED', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "HrAdvanceInstallmentStatus" AS ENUM
    ('PENDING', 'DEDUCTED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS hr_advance (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id              uuid NOT NULL,
  number                  text NOT NULL,
  employee_id             uuid NOT NULL,
  amount                  numeric(18,3) NOT NULL,
  currency                text NOT NULL DEFAULT 'TND',
  installments_count      integer NOT NULL,
  first_due_ym            text NOT NULL,
  reason                  text,
  notes                   text,
  status                  "HrAdvanceStatus" NOT NULL DEFAULT 'REQUESTED',
  requested_by_user_id    uuid,
  decided_by_user_id      uuid,
  decided_at              timestamptz(6),
  decision_note           text,
  disbursed_at            timestamptz(6),
  disbursement_method     text,
  csh_disbursement_id     uuid,
  fin_payment_id          uuid,
  disbursement_gl_entry_id uuid,
  disbursed_by_user_id    uuid,
  version                 integer NOT NULL DEFAULT 0,
  created_at              timestamptz(6) NOT NULL DEFAULT now(),
  updated_at              timestamptz(6) NOT NULL DEFAULT now(),
  deleted_at              timestamptz(6),
  CONSTRAINT hr_advance_company_id_number_key UNIQUE (company_id, number),
  CONSTRAINT hr_advance_employee_id_fkey
    FOREIGN KEY (employee_id) REFERENCES hr_employee(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS hr_advance_company_id_status_idx
  ON hr_advance (company_id, status);
CREATE INDEX IF NOT EXISTS hr_advance_company_id_employee_id_status_idx
  ON hr_advance (company_id, employee_id, status);
CREATE INDEX IF NOT EXISTS hr_advance_company_id_created_at_idx
  ON hr_advance (company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS hr_advance_installment (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL,
  advance_id  uuid NOT NULL,
  seq         integer NOT NULL,
  due_ym      text NOT NULL,
  amount      numeric(18,3) NOT NULL,
  status      "HrAdvanceInstallmentStatus" NOT NULL DEFAULT 'PENDING',
  bulletin_id uuid,
  deducted_at timestamptz(6),
  version     integer NOT NULL DEFAULT 0,
  created_at  timestamptz(6) NOT NULL DEFAULT now(),
  updated_at  timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT hr_advance_installment_advance_id_seq_key UNIQUE (advance_id, seq),
  CONSTRAINT hr_advance_installment_advance_id_fkey
    FOREIGN KEY (advance_id) REFERENCES hr_advance(id) ON DELETE CASCADE,
  CONSTRAINT hr_advance_installment_bulletin_id_fkey
    FOREIGN KEY (bulletin_id) REFERENCES hr_bulletin(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS hr_advance_installment_company_id_due_ym_status_idx
  ON hr_advance_installment (company_id, due_ym, status);
CREATE INDEX IF NOT EXISTS hr_advance_installment_company_id_advance_id_idx
  ON hr_advance_installment (company_id, advance_id);
CREATE INDEX IF NOT EXISTS hr_advance_installment_company_id_bulletin_id_idx
  ON hr_advance_installment (company_id, bulletin_id);

ALTER TABLE hr_bulletin
  ADD COLUMN IF NOT EXISTS advance_deduction numeric(18,3) NOT NULL DEFAULT 0;
ALTER TABLE hr_bulletin
  ADD COLUMN IF NOT EXISTS net_paid numeric(18,3);

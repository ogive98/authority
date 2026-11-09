-- Équipements / tenues (EPI) — catalogue, stock dédié, dotations et décharges.
-- Idempotent : peut être rejoué sans perte de données.

DO $$ BEGIN
  CREATE TYPE "HrPpeCategory" AS ENUM ('CLOTHING', 'FOOTWEAR', 'HELMET', 'GLOVES', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "HrPpeIssueStatus" AS ENUM ('ISSUED', 'RETURNED', 'LOST');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS hr_ppe_item (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL,
  code        text NOT NULL,
  name        text NOT NULL,
  category    "HrPpeCategory" NOT NULL DEFAULT 'OTHER',
  size        text,
  unit        text NOT NULL DEFAULT 'UNITE',
  on_hand     numeric(18,3) NOT NULL DEFAULT 0,
  min_qty     numeric(18,3) NOT NULL DEFAULT 0,
  unit_cost   numeric(18,3),
  active      boolean NOT NULL DEFAULT true,
  version     integer NOT NULL DEFAULT 0,
  created_at  timestamptz(6) NOT NULL DEFAULT now(),
  updated_at  timestamptz(6) NOT NULL DEFAULT now(),
  deleted_at  timestamptz(6),
  CONSTRAINT hr_ppe_item_company_id_code_key UNIQUE (company_id, code)
);

CREATE INDEX IF NOT EXISTS hr_ppe_item_company_id_active_idx
  ON hr_ppe_item (company_id, active);
CREATE INDEX IF NOT EXISTS hr_ppe_item_company_id_category_idx
  ON hr_ppe_item (company_id, category);
CREATE INDEX IF NOT EXISTS hr_ppe_item_company_id_created_at_idx
  ON hr_ppe_item (company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS hr_ppe_receipt (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id         uuid NOT NULL,
  item_id            uuid NOT NULL,
  quantity           numeric(18,3) NOT NULL,
  received_at        date NOT NULL,
  reference          text,
  notes              text,
  created_by_user_id uuid,
  version            integer NOT NULL DEFAULT 0,
  created_at         timestamptz(6) NOT NULL DEFAULT now(),
  updated_at         timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT hr_ppe_receipt_item_id_fkey
    FOREIGN KEY (item_id) REFERENCES hr_ppe_item(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS hr_ppe_receipt_company_id_item_id_received_at_idx
  ON hr_ppe_receipt (company_id, item_id, received_at DESC);
CREATE INDEX IF NOT EXISTS hr_ppe_receipt_company_id_created_at_idx
  ON hr_ppe_receipt (company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS hr_ppe_issue (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id            uuid NOT NULL,
  employee_id           uuid NOT NULL,
  item_id               uuid NOT NULL,
  quantity              numeric(18,3) NOT NULL,
  issued_at             date NOT NULL,
  condition             text NOT NULL DEFAULT 'NEW',
  status                "HrPpeIssueStatus" NOT NULL DEFAULT 'ISSUED',
  returned_at           date,
  return_condition      text,
  acknowledged_at       timestamptz(6),
  acknowledged_by_name  text,
  discharge_document_id uuid,
  unit_cost             numeric(18,3),
  gl_entry_id           uuid,
  gl_entry_number       text,
  gl_skip_reason        text,
  notes                 text,
  created_by_user_id    uuid,
  version               integer NOT NULL DEFAULT 0,
  created_at            timestamptz(6) NOT NULL DEFAULT now(),
  updated_at            timestamptz(6) NOT NULL DEFAULT now(),
  deleted_at            timestamptz(6),
  CONSTRAINT hr_ppe_issue_employee_id_fkey
    FOREIGN KEY (employee_id) REFERENCES hr_employee(id) ON DELETE CASCADE,
  CONSTRAINT hr_ppe_issue_item_id_fkey
    FOREIGN KEY (item_id) REFERENCES hr_ppe_item(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS hr_ppe_issue_company_id_employee_id_status_idx
  ON hr_ppe_issue (company_id, employee_id, status);
CREATE INDEX IF NOT EXISTS hr_ppe_issue_company_id_item_id_idx
  ON hr_ppe_issue (company_id, item_id);
CREATE INDEX IF NOT EXISTS hr_ppe_issue_company_id_issued_at_idx
  ON hr_ppe_issue (company_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS hr_ppe_issue_company_id_created_at_idx
  ON hr_ppe_issue (company_id, created_at DESC);

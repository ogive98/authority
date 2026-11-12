-- Client label variants: a template may be bound to one customer.
ALTER TABLE "lbl_template" ADD COLUMN "customer_id" UUID;

CREATE INDEX "lbl_template_company_id_customer_id_idx"
  ON "lbl_template" ("company_id", "customer_id");

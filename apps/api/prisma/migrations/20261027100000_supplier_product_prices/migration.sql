CREATE TYPE "SupSupplierPriceBasis" AS ENUM ('HT', 'TTC');

CREATE TABLE "sup_supplier_product" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "preferred" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "sup_supplier_product_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sup_supplier_product_version_check" CHECK ("version" >= 0),
    CONSTRAINT "sup_supplier_product_preferred_active_check" CHECK (NOT "preferred" OR "active"),
    CONSTRAINT "sup_supplier_product_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "sup_supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sup_supplier_product_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "prd_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "sup_supplier_product_company_id_supplier_id_product_id_key" ON "sup_supplier_product"("company_id", "supplier_id", "product_id");
CREATE UNIQUE INDEX "sup_supplier_product_company_id_id_key" ON "sup_supplier_product"("company_id", "id");
CREATE INDEX "sup_supplier_product_company_id_supplier_id_id_idx" ON "sup_supplier_product"("company_id", "supplier_id", "id");
CREATE UNIQUE INDEX "sup_supplier_product_active_preferred_key" ON "sup_supplier_product"("company_id", "product_id") WHERE "active" AND "preferred";

-- Prices are appended by the API; a same-date correction gets a new revision.
CREATE TABLE "sup_supplier_price" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "supplier_product_id" UUID NOT NULL,
    "unit_price" DECIMAL(18,3) NOT NULL,
    "price_basis" "SupSupplierPriceBasis" NOT NULL,
    "uom" TEXT NOT NULL,
    "valid_from" DATE NOT NULL,
    "tax_code_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sup_supplier_price_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sup_supplier_price_positive_check" CHECK ("unit_price" > 0 AND "unit_price" <> 'NaN'::numeric),
    CONSTRAINT "sup_supplier_price_revision_check" CHECK ("revision" > 0),
    CONSTRAINT "sup_supplier_price_uom_check" CHECK (length(btrim("uom")) > 0),
    CONSTRAINT "sup_supplier_price_date_check" CHECK ("valid_from" BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
    CONSTRAINT "sup_supplier_price_company_id_supplier_product_id_fkey" FOREIGN KEY ("company_id", "supplier_product_id") REFERENCES "sup_supplier_product"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sup_supplier_price_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_code"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "sup_supplier_price_supplier_product_id_revision_key" ON "sup_supplier_price"("supplier_product_id", "revision");
CREATE INDEX "sup_supplier_price_resolution_idx" ON "sup_supplier_price"("company_id", "supplier_product_id", "valid_from" DESC, "revision" DESC);
CREATE INDEX "sup_supplier_price_tax_code_id_idx" ON "sup_supplier_price"("tax_code_id");

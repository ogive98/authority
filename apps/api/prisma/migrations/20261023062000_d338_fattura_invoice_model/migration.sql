-- AlterTable
ALTER TABLE "fin_invoice_line" ADD COLUMN     "discount_pct" DECIMAL(5,2),
ADD COLUMN     "lot" VARCHAR(64),
ADD COLUMN     "uom" VARCHAR(16);

-- AlterTable
ALTER TABLE "org_company" ADD COLUMN     "address_line1" TEXT,
ADD COLUMN     "address_line2" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "factory_site" TEXT,
ADD COLUMN     "fiscal_matricule" TEXT,
ADD COLUMN     "logo_document_id" UUID,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "website" TEXT;


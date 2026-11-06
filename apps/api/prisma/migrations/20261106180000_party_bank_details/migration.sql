-- Coordonnées bancaires client / fournisseur (reçus et ordres de virement caisse).
ALTER TABLE "cus_customer"
    ADD COLUMN "bank_name" TEXT,
    ADD COLUMN "rib" TEXT,
    ADD COLUMN "iban" TEXT;

ALTER TABLE "sup_supplier"
    ADD COLUMN "bank_name" TEXT,
    ADD COLUMN "rib" TEXT,
    ADD COLUMN "iban" TEXT;

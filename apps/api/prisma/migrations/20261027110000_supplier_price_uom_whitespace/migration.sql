ALTER TABLE "sup_supplier_price"
    ADD CONSTRAINT "sup_supplier_price_uom_non_whitespace_check"
    CHECK ("uom" ~ '[^[:space:]]');

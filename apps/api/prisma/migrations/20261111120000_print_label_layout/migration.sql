-- Visual label editor: absolute-mm layout + preprinted artwork guide (guide is never printed).
ALTER TABLE "lbl_template"
  ADD COLUMN "layout_json" JSONB,
  ADD COLUMN "background_image" BYTEA,
  ADD COLUMN "background_mime" TEXT;

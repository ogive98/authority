-- Overlay labels: net package weight + copy rule on the product, and the
-- per-template TSC calibration (rotation / offsets / scale). Additive only.

-- AlterTable
ALTER TABLE "prd_product" ADD COLUMN     "net_weight_g" INTEGER,
ADD COLUMN     "label_rule" TEXT NOT NULL DEFAULT 'AUTO';

-- AlterTable
ALTER TABLE "lbl_template" ADD COLUMN     "rotation_deg" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "offset_x_mm" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "offset_y_mm" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "scale_percent" INTEGER NOT NULL DEFAULT 100;

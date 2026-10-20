-- AlterTable
ALTER TABLE "cus_customer" ADD COLUMN     "habitual_driver_id" UUID;

-- AlterTable
ALTER TABLE "hr_employee" ADD COLUMN     "delivery_zone_id" UUID;

-- AlterTable
ALTER TABLE "sal_order" ADD COLUMN     "preferred_driver_id" UUID,
ADD COLUMN     "stock_shortage" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "cus_customer_company_id_habitual_driver_id_idx" ON "cus_customer"("company_id", "habitual_driver_id");

-- CreateIndex
CREATE INDEX "sal_order_company_id_preferred_driver_id_idx" ON "sal_order"("company_id", "preferred_driver_id");

-- AddForeignKey
ALTER TABLE "cus_customer" ADD CONSTRAINT "cus_customer_habitual_driver_id_fkey" FOREIGN KEY ("habitual_driver_id") REFERENCES "hr_employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sal_order" ADD CONSTRAINT "sal_order_preferred_driver_id_fkey" FOREIGN KEY ("preferred_driver_id") REFERENCES "hr_employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_employee" ADD CONSTRAINT "hr_employee_delivery_zone_id_fkey" FOREIGN KEY ("delivery_zone_id") REFERENCES "cus_zone"("id") ON DELETE SET NULL ON UPDATE CASCADE;


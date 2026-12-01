-- CreateEnum (idempotent to tolerate databases that were synced with `prisma db push`)
DO $$
BEGIN
  CREATE TYPE "PurchaseDeliveryLocation" AS ENUM ('SITE', 'INVENTORY');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable
ALTER TABLE "PurchaseOrder"
  ADD COLUMN IF NOT EXISTS "expectedDeliveryDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deliveryLocation" "PurchaseDeliveryLocation",
  ADD COLUMN IF NOT EXISTS "deliveryScheduledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deliveryScheduledById" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PurchaseOrder_expectedDeliveryDate_idx" ON "PurchaseOrder"("expectedDeliveryDate");

-- AddForeignKey
DO $$
BEGIN
  ALTER TABLE "PurchaseOrder"
    ADD CONSTRAINT "PurchaseOrder_deliveryScheduledById_fkey"
    FOREIGN KEY ("deliveryScheduledById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Add PO delivery overdue & reschedule notification types
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PO_DELIVERY_OVERDUE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PO_DELIVERY_RESCHEDULED';

-- Track per-material expected delivery date, reschedule metadata, and overdue alert deduplication
ALTER TABLE "MaterialIndentItem"
  ADD COLUMN IF NOT EXISTS "expectedDeliveryDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deliveryRescheduledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deliveryRescheduledById" TEXT,
  ADD COLUMN IF NOT EXISTS "overdueAlertSentForDate" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "MaterialIndentItem_expectedDeliveryDate_idx"
  ON "MaterialIndentItem"("expectedDeliveryDate");

DO $$
BEGIN
  ALTER TABLE "MaterialIndentItem"
    ADD CONSTRAINT "MaterialIndentItem_deliveryRescheduledById_fkey"
    FOREIGN KEY ("deliveryRescheduledById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

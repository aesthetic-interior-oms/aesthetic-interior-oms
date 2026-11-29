-- Add APPROVED and RECEIVED to MaterialItemStatus enum
ALTER TYPE "MaterialItemStatus" ADD VALUE IF NOT EXISTS 'APPROVED';
ALTER TYPE "MaterialItemStatus" ADD VALUE IF NOT EXISTS 'RECEIVED';

-- Add MaterialDeliveryMethod enum
DO $$ BEGIN
  CREATE TYPE "MaterialDeliveryMethod" AS ENUM ('VENDOR', 'OWN_TEAM');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Add delivery tracking columns to MaterialRequisitionItem
ALTER TABLE "MaterialRequisitionItem"
  ADD COLUMN IF NOT EXISTS "deliveryDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deliveryMethod" "MaterialDeliveryMethod",
  ADD COLUMN IF NOT EXISTS "deliveredAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "receivedQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "receivedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "receivedById" TEXT,
  ADD COLUMN IF NOT EXISTS "responsibleUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "appliedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "appliedById" TEXT;

-- Add indexes for new columns
CREATE INDEX IF NOT EXISTS "MaterialRequisitionItem_responsibleUserId_idx" ON "MaterialRequisitionItem"("responsibleUserId");

-- Add FK constraints for new columns on MaterialRequisitionItem
ALTER TABLE "MaterialRequisitionItem"
  ADD CONSTRAINT "MaterialRequisitionItem_receivedById_fkey"
    FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
    DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE "MaterialRequisitionItem"
  ADD CONSTRAINT "MaterialRequisitionItem_responsibleUserId_fkey"
    FOREIGN KEY ("responsibleUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
    DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE "MaterialRequisitionItem"
  ADD CONSTRAINT "MaterialRequisitionItem_appliedById_fkey"
    FOREIGN KEY ("appliedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
    DEFERRABLE INITIALLY DEFERRED;

-- Add materialReceipts column on SiteDeliveryLog (relation-only, no column needed)

-- Create SiteMaterialReceipt table
CREATE TABLE IF NOT EXISTS "SiteMaterialReceipt" (
  "id" TEXT NOT NULL,
  "leadId" TEXT NOT NULL,
  "requisitionItemId" TEXT NOT NULL,
  "deliveryLogId" TEXT,
  "receivedById" TEXT NOT NULL,
  "quantityReceived" DOUBLE PRECISION NOT NULL,
  "deliveryMethod" "MaterialDeliveryMethod",
  "deliveryDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "condition" "SiteDeliveryCondition" NOT NULL DEFAULT 'GOOD',
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SiteMaterialReceipt_pkey" PRIMARY KEY ("id")
);

-- Indexes for SiteMaterialReceipt
CREATE INDEX IF NOT EXISTS "SiteMaterialReceipt_leadId_idx" ON "SiteMaterialReceipt"("leadId");
CREATE INDEX IF NOT EXISTS "SiteMaterialReceipt_requisitionItemId_idx" ON "SiteMaterialReceipt"("requisitionItemId");
CREATE INDEX IF NOT EXISTS "SiteMaterialReceipt_receivedById_idx" ON "SiteMaterialReceipt"("receivedById");

-- FK constraints for SiteMaterialReceipt
ALTER TABLE "SiteMaterialReceipt"
  ADD CONSTRAINT "SiteMaterialReceipt_leadId_fkey"
    FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SiteMaterialReceipt"
  ADD CONSTRAINT "SiteMaterialReceipt_requisitionItemId_fkey"
    FOREIGN KEY ("requisitionItemId") REFERENCES "MaterialRequisitionItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SiteMaterialReceipt"
  ADD CONSTRAINT "SiteMaterialReceipt_deliveryLogId_fkey"
    FOREIGN KEY ("deliveryLogId") REFERENCES "SiteDeliveryLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SiteMaterialReceipt"
  ADD CONSTRAINT "SiteMaterialReceipt_receivedById_fkey"
    FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

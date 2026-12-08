-- AlterEnum
ALTER TYPE "MaterialIndentStatus" ADD VALUE IF NOT EXISTS 'DRAFT';
ALTER TYPE "MaterialIndentStatus" ADD VALUE IF NOT EXISTS 'PENDING_APPROVAL';
ALTER TYPE "MaterialIndentStatus" ADD VALUE IF NOT EXISTS 'LEADER_APPROVED';
ALTER TYPE "MaterialIndentStatus" ADD VALUE IF NOT EXISTS 'FINAL_APPROVED';
ALTER TYPE "MaterialIndentStatus" ADD VALUE IF NOT EXISTS 'PURCHASED';

-- AlterTable
ALTER TABLE "MaterialIndent"
  ALTER COLUMN "status" SET DEFAULT 'DRAFT',
  ADD COLUMN IF NOT EXISTS "submittedById" TEXT,
  ADD COLUMN IF NOT EXISTS "submittedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "approvedById" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "finalApprovedById" TEXT,
  ADD COLUMN IF NOT EXISTS "finalApprovedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rejectedById" TEXT,
  ADD COLUMN IF NOT EXISTS "rejectedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT,
  ADD COLUMN IF NOT EXISTS "purchasedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MaterialIndent_status_idx" ON "MaterialIndent"("status");

-- AddForeignKey
ALTER TABLE "MaterialIndent" ADD CONSTRAINT "MaterialIndent_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MaterialIndent" ADD CONSTRAINT "MaterialIndent_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MaterialIndent" ADD CONSTRAINT "MaterialIndent_finalApprovedById_fkey" FOREIGN KEY ("finalApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MaterialIndent" ADD CONSTRAINT "MaterialIndent_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

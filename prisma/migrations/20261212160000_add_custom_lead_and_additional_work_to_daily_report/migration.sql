ALTER TYPE "QuotationWorkType" ADD VALUE IF NOT EXISTS 'ADDITIONAL';

ALTER TABLE "QuotationDailyWorkReport"
  ALTER COLUMN "leadId" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "customLeadName" TEXT,
  ADD COLUMN IF NOT EXISTS "customWorkType" TEXT;

DROP INDEX IF EXISTS "QuotationDailyWorkReport_userId_leadId_dateKey_workType_key";
CREATE INDEX IF NOT EXISTS "QuotationDailyWorkReport_userId_dateKey_workType_idx"
  ON "QuotationDailyWorkReport"("userId", "dateKey", "workType");

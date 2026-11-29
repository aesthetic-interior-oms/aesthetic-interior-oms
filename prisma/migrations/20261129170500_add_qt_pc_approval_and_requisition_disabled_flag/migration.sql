-- AlterTable
ALTER TABLE "QuotationWorkSubmission" ADD COLUMN "approvalStatus" TEXT NOT NULL DEFAULT 'APPROVED',
ADD COLUMN "submittedByRole" TEXT,
ADD COLUMN "forwardedToAccountsAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MaterialRequisitionItem" ADD COLUMN "isQuotationDisabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "quotationDisabledAt" TIMESTAMP(3),
ADD COLUMN "quotationDisabledNote" TEXT;

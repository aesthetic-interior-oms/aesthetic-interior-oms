-- AlterTable
ALTER TABLE "Lead" ADD COLUMN "activeAgreementSubmissionId" TEXT;

-- AlterTable
ALTER TABLE "AgreementValueLog" ADD COLUMN "quotationSubmissionId" TEXT;

-- AlterTable
ALTER TABLE "QuotationWorkSubmission" ADD COLUMN "isActiveAgreement" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "promotedToAgreementAt" TIMESTAMP(3),
ADD COLUMN "promotedById" TEXT,
ADD COLUMN "impactAnalysis" JSONB;

-- CreateIndex
CREATE INDEX "AgreementValueLog_quotationSubmissionId_idx" ON "AgreementValueLog"("quotationSubmissionId");

-- CreateIndex
CREATE INDEX "QuotationWorkSubmission_isActiveAgreement_idx" ON "QuotationWorkSubmission"("isActiveAgreement");

-- AddForeignKey
ALTER TABLE "AgreementValueLog" ADD CONSTRAINT "AgreementValueLog_quotationSubmissionId_fkey" FOREIGN KEY ("quotationSubmissionId") REFERENCES "QuotationWorkSubmission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationWorkSubmission" ADD CONSTRAINT "QuotationWorkSubmission_promotedById_fkey" FOREIGN KEY ("promotedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

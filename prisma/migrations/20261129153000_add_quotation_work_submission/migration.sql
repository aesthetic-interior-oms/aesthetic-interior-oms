-- CreateTable
CREATE TABLE "QuotationWorkSubmission" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "versionName" TEXT NOT NULL,
    "note" TEXT,
    "isPostAgreement" BOOLEAN NOT NULL DEFAULT false,
    "contentSnapshot" JSONB,
    "grandTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "productCount" INTEGER NOT NULL DEFAULT 0,
    "changesSummary" JSONB,
    "quotationType" TEXT,
    "department" "LeadAssignmentDepartment" NOT NULL DEFAULT 'QUOTATION',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuotationWorkSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationWorkSubmissionFile" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "sizeBytes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuotationWorkSubmissionFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuotationWorkSubmission_leadId_idx" ON "QuotationWorkSubmission"("leadId");

-- CreateIndex
CREATE INDEX "QuotationWorkSubmission_submittedById_idx" ON "QuotationWorkSubmission"("submittedById");

-- CreateIndex
CREATE INDEX "QuotationWorkSubmission_submittedAt_idx" ON "QuotationWorkSubmission"("submittedAt");

-- CreateIndex
CREATE INDEX "QuotationWorkSubmission_isPostAgreement_idx" ON "QuotationWorkSubmission"("isPostAgreement");

-- CreateIndex
CREATE INDEX "QuotationWorkSubmission_department_idx" ON "QuotationWorkSubmission"("department");

-- CreateIndex
CREATE INDEX "QuotationWorkSubmissionFile_submissionId_idx" ON "QuotationWorkSubmissionFile"("submissionId");

-- AddForeignKey
ALTER TABLE "QuotationWorkSubmission" ADD CONSTRAINT "QuotationWorkSubmission_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationWorkSubmission" ADD CONSTRAINT "QuotationWorkSubmission_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationWorkSubmissionFile" ADD CONSTRAINT "QuotationWorkSubmissionFile_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "QuotationWorkSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

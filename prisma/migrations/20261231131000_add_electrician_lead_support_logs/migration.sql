-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "ElectricianAssignmentRole" AS ENUM ('LEAD', 'SUPPORT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "ElectricianAssignmentStatus" AS ENUM ('PENDING', 'ACCEPTED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ELECTRICAL_ASSIGNMENT';

-- AlterTable LeadAssignment
ALTER TABLE "LeadAssignment"
ADD COLUMN IF NOT EXISTS "electricianRole" "ElectricianAssignmentRole",
ADD COLUMN IF NOT EXISTS "assignmentStatus" "ElectricianAssignmentStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN IF NOT EXISTS "assignedById" TEXT,
ADD COLUMN IF NOT EXISTS "acceptedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "notificationReceivedAt" TIMESTAMP(3);

-- AddForeignKey LeadAssignment.assignedById
DO $$ BEGIN
    ALTER TABLE "LeadAssignment"
    ADD CONSTRAINT "LeadAssignment_assignedById_fkey"
    FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateTable ElectricianSupportLog
CREATE TABLE IF NOT EXISTS "ElectricianSupportLog" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "electricianId" TEXT NOT NULL,
    "assignedById" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "presentAt" TIMESTAMP(3) NOT NULL,
    "status" "ElectricianAssignmentStatus" NOT NULL DEFAULT 'PENDING',
    "acceptedAt" TIMESTAMP(3),
    "notificationReceivedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ElectricianSupportLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ElectricianSupportLog_leadId_idx" ON "ElectricianSupportLog"("leadId");
CREATE INDEX IF NOT EXISTS "ElectricianSupportLog_electricianId_idx" ON "ElectricianSupportLog"("electricianId");
CREATE INDEX IF NOT EXISTS "ElectricianSupportLog_presentAt_idx" ON "ElectricianSupportLog"("presentAt");
CREATE INDEX IF NOT EXISTS "ElectricianSupportLog_status_idx" ON "ElectricianSupportLog"("status");

-- AddForeignKeys ElectricianSupportLog
DO $$ BEGIN
    ALTER TABLE "ElectricianSupportLog"
    ADD CONSTRAINT "ElectricianSupportLog_leadId_fkey"
    FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "ElectricianSupportLog"
    ADD CONSTRAINT "ElectricianSupportLog_electricianId_fkey"
    FOREIGN KEY ("electricianId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "ElectricianSupportLog"
    ADD CONSTRAINT "ElectricianSupportLog_assignedById_fkey"
    FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

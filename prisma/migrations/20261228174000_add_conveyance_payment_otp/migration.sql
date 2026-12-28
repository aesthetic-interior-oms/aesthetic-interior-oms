ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CONVEYANCE_PAYMENT_OTP';

CREATE TABLE IF NOT EXISTS "ConveyancePaymentOtp" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "generatedById" TEXT NOT NULL,
    "requestIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConveyancePaymentOtp_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ConveyancePaymentOtp_recipientId_status_expiresAt_idx"
    ON "ConveyancePaymentOtp"("recipientId", "status", "expiresAt");

CREATE INDEX IF NOT EXISTS "ConveyancePaymentOtp_generatedById_createdAt_idx"
    ON "ConveyancePaymentOtp"("generatedById", "createdAt");

ALTER TABLE "ConveyancePaymentOtp"
    ADD CONSTRAINT "ConveyancePaymentOtp_recipientId_fkey"
    FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ConveyancePaymentOtp"
    ADD CONSTRAINT "ConveyancePaymentOtp_generatedById_fkey"
    FOREIGN KEY ("generatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

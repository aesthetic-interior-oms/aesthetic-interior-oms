CREATE TABLE IF NOT EXISTS "ConveyanceCompanion" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConveyanceCompanion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ConveyanceCompanion_requestId_idx" ON "ConveyanceCompanion"("requestId");
CREATE INDEX IF NOT EXISTS "ConveyanceCompanion_userId_idx" ON "ConveyanceCompanion"("userId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ConveyanceCompanion_requestId_fkey'
    ) THEN
        ALTER TABLE "ConveyanceCompanion"
            ADD CONSTRAINT "ConveyanceCompanion_requestId_fkey"
            FOREIGN KEY ("requestId") REFERENCES "ConveyanceRequest"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ConveyanceCompanion_userId_fkey'
    ) THEN
        ALTER TABLE "ConveyanceCompanion"
            ADD CONSTRAINT "ConveyanceCompanion_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

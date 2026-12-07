CREATE TABLE IF NOT EXISTS "ConveyanceAuditLog" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "beforeData" JSONB NOT NULL,
    "afterData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConveyanceAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ConveyanceAuditLog_requestId_createdAt_idx"
    ON "ConveyanceAuditLog"("requestId", "createdAt");
CREATE INDEX IF NOT EXISTS "ConveyanceAuditLog_actorId_createdAt_idx"
    ON "ConveyanceAuditLog"("actorId", "createdAt");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ConveyanceAuditLog_actorId_fkey') THEN
        ALTER TABLE "ConveyanceAuditLog"
            ADD CONSTRAINT "ConveyanceAuditLog_actorId_fkey"
            FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

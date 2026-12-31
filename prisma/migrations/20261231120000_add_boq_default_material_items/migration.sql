-- CreateTable
CREATE TABLE IF NOT EXISTS "BoqDefaultMaterialItem" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "subType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '',
    "spec" TEXT NOT NULL DEFAULT '',
    "defaultUnit" TEXT NOT NULL DEFAULT 'Pcs',
    "description" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "serialNo" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoqDefaultMaterialItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BoqDefaultMaterialItem_scope_subType_isActive_serialNo_idx" ON "BoqDefaultMaterialItem"("scope", "subType", "isActive", "serialNo");

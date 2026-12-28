ALTER TABLE "ConveyanceRequest"
    ADD COLUMN IF NOT EXISTS "imageUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "ConveyanceRequest"
SET "imageUrls" = ARRAY["imageUrl"]
WHERE "imageUrl" IS NOT NULL
  AND BTRIM("imageUrl") <> ''
  AND COALESCE(array_length("imageUrls", 1), 0) = 0;

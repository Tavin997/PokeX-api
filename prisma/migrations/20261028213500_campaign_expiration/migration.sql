DELETE FROM "user_map_progress";

ALTER TABLE "user_map_progress"
ADD COLUMN "expires_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "user_map_progress"
ALTER COLUMN "expires_at" DROP DEFAULT;

CREATE INDEX "user_map_progress_expires_at_idx" ON "user_map_progress"("expires_at");

ALTER TABLE "user_map_progress"
ADD COLUMN "pending_capture_pokemon_id" INTEGER,
ADD COLUMN "pending_capture_level" INTEGER;

CREATE INDEX "user_map_progress_pending_capture_pokemon_id_idx"
ON "user_map_progress"("pending_capture_pokemon_id");

ALTER TABLE "user_map_progress"
ADD CONSTRAINT "user_map_progress_pending_capture_pokemon_id_fkey"
FOREIGN KEY ("pending_capture_pokemon_id") REFERENCES "pokemon"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

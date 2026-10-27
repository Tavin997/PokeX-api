-- CreateTable
CREATE TABLE "user_map_progress" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "map_data" JSONB NOT NULL,
    "current_node_id" TEXT,
    "visited_node_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "active_encounter_pokemon_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_map_progress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_map_progress_user_id_key" ON "user_map_progress"("user_id");

-- AddForeignKey
ALTER TABLE "user_map_progress" ADD CONSTRAINT "user_map_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_map_progress" ADD CONSTRAINT "user_map_progress_active_encounter_pokemon_id_fkey" FOREIGN KEY ("active_encounter_pokemon_id") REFERENCES "pokemon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

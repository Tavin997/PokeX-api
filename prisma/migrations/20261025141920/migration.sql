-- CreateTable
CREATE TABLE "pokedex_entries" (
    "user_id" TEXT NOT NULL,
    "pokemon_id" INTEGER NOT NULL,
    "caught" BOOLEAN NOT NULL DEFAULT false,
    "seen" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pokedex_entries_pkey" PRIMARY KEY ("user_id","pokemon_id")
);

-- CreateIndex
CREATE INDEX "pokedex_entries_user_id_caught_idx" ON "pokedex_entries"("user_id", "caught");

-- AddForeignKey
ALTER TABLE "pokedex_entries" ADD CONSTRAINT "pokedex_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pokedex_entries" ADD CONSTRAINT "pokedex_entries_pokemon_id_fkey" FOREIGN KEY ("pokemon_id") REFERENCES "pokemon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "user_pokemon" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "pokemon_id" INTEGER NOT NULL,
    "in_party" BOOLEAN NOT NULL DEFAULT false,
    "party_slot" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_pokemon_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_pokemon_user_id_in_party_idx" ON "user_pokemon"("user_id", "in_party");

-- CreateIndex
CREATE UNIQUE INDEX "user_pokemon_user_id_pokemon_id_key" ON "user_pokemon"("user_id", "pokemon_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_pokemon_user_id_party_slot_key" ON "user_pokemon"("user_id", "party_slot");

-- AddForeignKey
ALTER TABLE "user_pokemon" ADD CONSTRAINT "user_pokemon_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_pokemon" ADD CONSTRAINT "user_pokemon_pokemon_id_fkey" FOREIGN KEY ("pokemon_id") REFERENCES "pokemon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

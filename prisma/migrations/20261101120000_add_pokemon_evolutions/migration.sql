CREATE TABLE "pokemon_evolutions" (
    "from_pokemon_id" INTEGER NOT NULL,
    "to_pokemon_id" INTEGER NOT NULL,

    CONSTRAINT "pokemon_evolutions_pkey" PRIMARY KEY ("from_pokemon_id", "to_pokemon_id")
);

CREATE INDEX "pokemon_evolutions_to_pokemon_id_idx" ON "pokemon_evolutions"("to_pokemon_id");

ALTER TABLE "pokemon_evolutions"
ADD CONSTRAINT "pokemon_evolutions_from_pokemon_id_fkey"
FOREIGN KEY ("from_pokemon_id") REFERENCES "pokemon"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pokemon_evolutions"
ADD CONSTRAINT "pokemon_evolutions_to_pokemon_id_fkey"
FOREIGN KEY ("to_pokemon_id") REFERENCES "pokemon"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

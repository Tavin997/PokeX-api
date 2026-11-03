-- Pokémon no longer evolve during battles, and attributes follow the level: the campaign form and
-- the chosen attribute points go away.
ALTER TABLE "user_pokemon" DROP CONSTRAINT "user_pokemon_campaign_form_id_fkey";
ALTER TABLE "user_pokemon" DROP COLUMN "campaign_form_id",
DROP COLUMN "stat_points",
ADD COLUMN "first_evolution_level" INTEGER NOT NULL DEFAULT (floor(random() * 11) + 15)::integer,
ADD COLUMN "second_evolution_level" INTEGER NOT NULL DEFAULT (floor(random() * 25) + 26)::integer;

-- Pokémon already at or past their drawn levels evolve now. First stage: base species
-- (one random branch for Eevee).
UPDATE "user_pokemon" up
SET "pokemon_id" = (
	SELECT e."to_pokemon_id" FROM "pokemon_evolutions" e
	WHERE e."from_pokemon_id" = up."pokemon_id"
	ORDER BY random()
	LIMIT 1
)
WHERE up."level" >= up."first_evolution_level"
	AND EXISTS (SELECT 1 FROM "pokemon_evolutions" e WHERE e."from_pokemon_id" = up."pokemon_id")
	AND NOT EXISTS (SELECT 1 FROM "pokemon_evolutions" e WHERE e."to_pokemon_id" = up."pokemon_id");

-- Second stage: species that are the first evolution of a base species.
UPDATE "user_pokemon" up
SET "pokemon_id" = (
	SELECT e."to_pokemon_id" FROM "pokemon_evolutions" e
	WHERE e."from_pokemon_id" = up."pokemon_id"
	ORDER BY random()
	LIMIT 1
)
WHERE up."level" >= up."second_evolution_level"
	AND EXISTS (SELECT 1 FROM "pokemon_evolutions" e WHERE e."from_pokemon_id" = up."pokemon_id")
	AND EXISTS (
		SELECT 1 FROM "pokemon_evolutions" e
		WHERE e."to_pokemon_id" = up."pokemon_id"
			AND NOT EXISTS (SELECT 1 FROM "pokemon_evolutions" b WHERE b."to_pokemon_id" = e."from_pokemon_id")
	);

-- Evolving registers the new species as caught.
INSERT INTO "pokedex_entries" ("user_id", "pokemon_id", "seen", "caught", "created_at", "updated_at")
SELECT DISTINCT "user_id", "pokemon_id", true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "user_pokemon"
ON CONFLICT ("user_id", "pokemon_id") DO UPDATE SET "seen" = true, "caught" = true, "updated_at" = CURRENT_TIMESTAMP;

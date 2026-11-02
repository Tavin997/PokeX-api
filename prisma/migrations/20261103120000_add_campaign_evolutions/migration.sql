-- AlterTable
ALTER TABLE "user_pokemon" ADD COLUMN     "campaign_form_id" INTEGER;

-- AddForeignKey
ALTER TABLE "user_pokemon" ADD CONSTRAINT "user_pokemon_campaign_form_id_fkey" FOREIGN KEY ("campaign_form_id") REFERENCES "pokemon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Evolutions can no longer join the party: they are only reached by evolving in battle.
UPDATE "user_pokemon"
SET "in_party" = false, "party_slot" = NULL
WHERE "in_party" = true
  AND "pokemon_id" IN (SELECT "to_pokemon_id" FROM "pokemon_evolutions");

-- Close the gaps left in each party. Slots are 1..6 and unique per user, so only the
-- Pokémon that move are cleared first and then get their new slot.
CREATE TEMP TABLE "compacted_party_slots" AS
SELECT "id", ROW_NUMBER() OVER (PARTITION BY "user_id" ORDER BY "party_slot") AS "slot"
FROM "user_pokemon"
WHERE "in_party" = true AND "party_slot" IS NOT NULL;

UPDATE "user_pokemon"
SET "party_slot" = NULL
FROM "compacted_party_slots"
WHERE "user_pokemon"."id" = "compacted_party_slots"."id"
  AND "user_pokemon"."party_slot" <> "compacted_party_slots"."slot";

UPDATE "user_pokemon"
SET "party_slot" = "compacted_party_slots"."slot"
FROM "compacted_party_slots"
WHERE "user_pokemon"."id" = "compacted_party_slots"."id"
  AND "user_pokemon"."party_slot" IS NULL;

DROP TABLE "compacted_party_slots";

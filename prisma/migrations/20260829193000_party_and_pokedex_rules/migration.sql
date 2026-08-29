ALTER TABLE "user_pokemon"
  ADD CONSTRAINT "user_pokemon_party_slot_range"
  CHECK ("party_slot" IS NULL OR ("party_slot" BETWEEN 1 AND 6));

CREATE OR REPLACE FUNCTION enforce_user_party_limit()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW."in_party" = true THEN
    IF TG_OP = 'INSERT' THEN
      IF (
        SELECT COUNT(*)
        FROM "user_pokemon"
        WHERE "user_id" = NEW."user_id"
          AND "in_party" = true
      ) >= 6 THEN
        RAISE EXCEPTION 'Usuário já atingiu o limite de 6 Pokémon na party.';
      END IF;
    ELSE
      IF (
        SELECT COUNT(*)
        FROM "user_pokemon"
        WHERE "user_id" = NEW."user_id"
          AND "in_party" = true
          AND "id" <> NEW."id"
      ) >= 6 THEN
        RAISE EXCEPTION 'Usuário já atingiu o limite de 6 Pokémon na party.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trigger_user_party_limit" ON "user_pokemon";

CREATE TRIGGER "trigger_user_party_limit"
BEFORE INSERT OR UPDATE OF "in_party", "party_slot"
ON "user_pokemon"
FOR EACH ROW
EXECUTE FUNCTION enforce_user_party_limit();

CREATE OR REPLACE FUNCTION upsert_pokedex_entry_on_catch()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO "pokedex_entries" ("user_id", "pokemon_id", "seen", "caught", "created_at", "updated_at")
  VALUES (NEW."user_id", NEW."pokemon_id", true, true, NOW(), NOW())
  ON CONFLICT ("user_id", "pokemon_id")
  DO UPDATE SET
    "seen" = true,
    "caught" = true,
    "updated_at" = NOW();

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trigger_pokedex_catch" ON "user_pokemon";

CREATE TRIGGER "trigger_pokedex_catch"
AFTER INSERT OR UPDATE OF "pokemon_id"
ON "user_pokemon"
FOR EACH ROW
EXECUTE FUNCTION upsert_pokedex_entry_on_catch();

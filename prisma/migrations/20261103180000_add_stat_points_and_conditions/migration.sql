-- CreateEnum
CREATE TYPE "PokemonCondition" AS ENUM ('SLEEP', 'POISON', 'TOXIC', 'BURN', 'PARALYSIS', 'FREEZE');

-- AlterTable
ALTER TABLE "user_pokemon" ADD COLUMN     "campaign_sleep_turns" INTEGER,
ADD COLUMN     "campaign_status" "PokemonCondition",
ADD COLUMN     "stat_points" JSONB;


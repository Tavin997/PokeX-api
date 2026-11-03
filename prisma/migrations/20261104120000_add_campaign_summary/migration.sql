-- AlterTable
ALTER TABLE "user_map_progress" ADD COLUMN     "coins_earned" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "battles_won" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "experience_data" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "captured_pokemon_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "campaign_history" ADD COLUMN     "summary" JSONB;

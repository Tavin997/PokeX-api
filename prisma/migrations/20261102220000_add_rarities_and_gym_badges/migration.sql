-- CreateEnum
CREATE TYPE "PokemonRarity" AS ENUM ('COMMON', 'RARE', 'SUPER_RARE', 'EPIC', 'MYTHICAL', 'LEGENDARY');

-- AlterTable
ALTER TABLE "pokemon" ADD COLUMN     "rarity" "PokemonRarity" NOT NULL DEFAULT 'COMMON';

-- AlterTable
ALTER TABLE "campaign_history" ADD COLUMN     "gym" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "gym_badges" (
    "user_id" TEXT NOT NULL,
    "gym" INTEGER NOT NULL,
    "earned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gym_badges_pkey" PRIMARY KEY ("user_id","gym")
);

-- AddForeignKey
ALTER TABLE "gym_badges" ADD CONSTRAINT "gym_badges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


/*
  Warnings:

  - You are about to drop the column `abilities` on the `pokemon` table. All the data in the column will be lost.
  - You are about to drop the column `base_experience` on the `pokemon` table. All the data in the column will be lost.
  - You are about to drop the column `height` on the `pokemon` table. All the data in the column will be lost.
  - You are about to drop the column `weight` on the `pokemon` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "pokemon" DROP COLUMN "abilities",
DROP COLUMN "base_experience",
DROP COLUMN "height",
DROP COLUMN "weight";

-- CreateTable
CREATE TABLE "moves" (
    "id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "power" INTEGER,
    "accuracy" INTEGER,
    "pp" INTEGER,
    "type" TEXT NOT NULL,
    "damage_class" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "moves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pokemon_moves" (
    "pokemonId" INTEGER NOT NULL,
    "moveId" INTEGER NOT NULL,
    "versionGroupDetails" JSONB NOT NULL,

    CONSTRAINT "pokemon_moves_pkey" PRIMARY KEY ("pokemonId","moveId")
);

-- AddForeignKey
ALTER TABLE "pokemon_moves" ADD CONSTRAINT "pokemon_moves_pokemonId_fkey" FOREIGN KEY ("pokemonId") REFERENCES "pokemon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pokemon_moves" ADD CONSTRAINT "pokemon_moves_moveId_fkey" FOREIGN KEY ("moveId") REFERENCES "moves"("id") ON DELETE CASCADE ON UPDATE CASCADE;

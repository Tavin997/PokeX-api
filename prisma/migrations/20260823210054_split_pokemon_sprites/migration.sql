/*
  Warnings:

  - You are about to drop the column `sprite_url` on the `pokemon` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "pokemon" DROP COLUMN "sprite_url",
ADD COLUMN     "back_sprite_url" TEXT,
ADD COLUMN     "front_sprite_url" TEXT;

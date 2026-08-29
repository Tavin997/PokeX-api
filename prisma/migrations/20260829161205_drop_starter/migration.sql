/*
  Warnings:

  - You are about to drop the column `starter_pokemon` on the `users` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "users" DROP CONSTRAINT "users_starter_pokemon_fkey";

-- DropIndex
DROP INDEX "user_pokemon_user_id_pokemon_id_key";

-- AlterTable
ALTER TABLE "user_pokemon" ADD COLUMN     "experience" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "level" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "users" DROP COLUMN "starter_pokemon",
ADD COLUMN     "experience" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "level" INTEGER NOT NULL DEFAULT 1;

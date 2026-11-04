-- CreateEnum
CREATE TYPE "MoveLearnMethod" AS ENUM ('LEVEL_UP', 'MACHINE');

-- CreateEnum
CREATE TYPE "ItemCategory" AS ENUM ('POKE_BALL', 'MEDICINE', 'BATTLE', 'LEVEL', 'EVOLUTION', 'HELD', 'MACHINE');

-- DropForeignKey
ALTER TABLE "pokemon_moves" DROP CONSTRAINT "pokemon_moves_pokemonId_fkey";

-- DropForeignKey
ALTER TABLE "pokemon_moves" DROP CONSTRAINT "pokemon_moves_moveId_fkey";

-- AlterTable
ALTER TABLE "pokemon_evolutions" ADD COLUMN     "item_id" INTEGER;

-- AlterTable
ALTER TABLE "moves" ADD COLUMN     "effect" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "user_pokemon" ADD COLUMN     "held_item_id" INTEGER,
ADD COLUMN     "known_move_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "move_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- DropTable
DROP TABLE "pokemon_moves";

-- CreateTable
CREATE TABLE "pokemon_learnsets" (
    "pokemon_id" INTEGER NOT NULL,
    "move_id" INTEGER NOT NULL,
    "method" "MoveLearnMethod" NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "pokemon_learnsets_pkey" PRIMARY KEY ("pokemon_id","method","move_id","level")
);

-- CreateTable
CREATE TABLE "items" (
    "id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "category" "ItemCategory" NOT NULL,
    "price" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "sprite_url" TEXT,
    "effect" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_items" (
    "user_id" TEXT NOT NULL,
    "item_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_items_pkey" PRIMARY KEY ("user_id","item_id")
);

-- CreateTable
CREATE TABLE "item_listings" (
    "id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "item_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "status" "SaleListingStatus" NOT NULL DEFAULT 'OPEN',
    "buyer_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sold_at" TIMESTAMP(3),

    CONSTRAINT "item_listings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pokemon_learnsets_move_id_idx" ON "pokemon_learnsets"("move_id");

-- CreateIndex
CREATE UNIQUE INDEX "items_name_key" ON "items"("name");

-- CreateIndex
CREATE INDEX "item_listings_status_created_at_idx" ON "item_listings"("status", "created_at");

-- CreateIndex
CREATE INDEX "item_listings_seller_id_status_idx" ON "item_listings"("seller_id", "status");

-- AddForeignKey
ALTER TABLE "pokemon_evolutions" ADD CONSTRAINT "pokemon_evolutions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pokemon_learnsets" ADD CONSTRAINT "pokemon_learnsets_pokemon_id_fkey" FOREIGN KEY ("pokemon_id") REFERENCES "pokemon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pokemon_learnsets" ADD CONSTRAINT "pokemon_learnsets_move_id_fkey" FOREIGN KEY ("move_id") REFERENCES "moves"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_items" ADD CONSTRAINT "user_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_items" ADD CONSTRAINT "user_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_listings" ADD CONSTRAINT "item_listings_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_listings" ADD CONSTRAINT "item_listings_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_listings" ADD CONSTRAINT "item_listings_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_pokemon" ADD CONSTRAINT "user_pokemon_held_item_id_fkey" FOREIGN KEY ("held_item_id") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE;


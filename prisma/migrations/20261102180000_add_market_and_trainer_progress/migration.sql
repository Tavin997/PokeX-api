-- CreateEnum
CREATE TYPE "TradeOfferStatus" AS ENUM ('OPEN', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OnlineMatchEndReason" AS ENUM ('KNOCKOUT', 'FORFEIT');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "coins" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "experience" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "trade_offers" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "offered_user_pokemon_id" TEXT NOT NULL,
    "requested_pokemon_id" INTEGER NOT NULL,
    "status" "TradeOfferStatus" NOT NULL DEFAULT 'OPEN',
    "accepted_by_id" TEXT,
    "received_user_pokemon_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "trade_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "online_matches" (
    "id" TEXT NOT NULL,
    "room_code" TEXT NOT NULL,
    "winner_id" TEXT,
    "loser_id" TEXT,
    "end_reason" "OnlineMatchEndReason" NOT NULL,
    "turns" INTEGER NOT NULL,
    "winner_experience" INTEGER NOT NULL,
    "loser_experience" INTEGER NOT NULL,
    "finished_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "online_matches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "trade_offers_status_created_at_idx" ON "trade_offers"("status", "created_at");

-- CreateIndex
CREATE INDEX "trade_offers_owner_id_status_idx" ON "trade_offers"("owner_id", "status");

-- CreateIndex
CREATE INDEX "trade_offers_offered_user_pokemon_id_status_idx" ON "trade_offers"("offered_user_pokemon_id", "status");

-- CreateIndex
CREATE INDEX "online_matches_winner_id_finished_at_idx" ON "online_matches"("winner_id", "finished_at");

-- CreateIndex
CREATE INDEX "online_matches_loser_id_finished_at_idx" ON "online_matches"("loser_id", "finished_at");

-- AddForeignKey
ALTER TABLE "trade_offers" ADD CONSTRAINT "trade_offers_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_offers" ADD CONSTRAINT "trade_offers_accepted_by_id_fkey" FOREIGN KEY ("accepted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_offers" ADD CONSTRAINT "trade_offers_offered_user_pokemon_id_fkey" FOREIGN KEY ("offered_user_pokemon_id") REFERENCES "user_pokemon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_offers" ADD CONSTRAINT "trade_offers_received_user_pokemon_id_fkey" FOREIGN KEY ("received_user_pokemon_id") REFERENCES "user_pokemon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_offers" ADD CONSTRAINT "trade_offers_requested_pokemon_id_fkey" FOREIGN KEY ("requested_pokemon_id") REFERENCES "pokemon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_matches" ADD CONSTRAINT "online_matches_winner_id_fkey" FOREIGN KEY ("winner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_matches" ADD CONSTRAINT "online_matches_loser_id_fkey" FOREIGN KEY ("loser_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


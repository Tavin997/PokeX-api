-- AlterTable
ALTER TABLE "rooms" ADD COLUMN     "battle_data" JSONB,
ADD COLUMN     "battle_version" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "winner_id" TEXT;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_winner_id_fkey" FOREIGN KEY ("winner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


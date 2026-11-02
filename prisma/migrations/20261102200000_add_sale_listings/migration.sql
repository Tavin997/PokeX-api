-- CreateEnum
CREATE TYPE "SaleListingStatus" AS ENUM ('OPEN', 'SOLD', 'CANCELLED');

-- CreateTable
CREATE TABLE "sale_listings" (
    "id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "user_pokemon_id" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "status" "SaleListingStatus" NOT NULL DEFAULT 'OPEN',
    "buyer_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sold_at" TIMESTAMP(3),

    CONSTRAINT "sale_listings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sale_listings_status_created_at_idx" ON "sale_listings"("status", "created_at");

-- CreateIndex
CREATE INDEX "sale_listings_seller_id_status_idx" ON "sale_listings"("seller_id", "status");

-- CreateIndex
CREATE INDEX "sale_listings_user_pokemon_id_status_idx" ON "sale_listings"("user_pokemon_id", "status");

-- AddForeignKey
ALTER TABLE "sale_listings" ADD CONSTRAINT "sale_listings_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_listings" ADD CONSTRAINT "sale_listings_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_listings" ADD CONSTRAINT "sale_listings_user_pokemon_id_fkey" FOREIGN KEY ("user_pokemon_id") REFERENCES "user_pokemon"("id") ON DELETE CASCADE ON UPDATE CASCADE;


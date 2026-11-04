-- Shop perks: Great and Master Balls, perks that last until the campaign ends and the current shop offer.
ALTER TABLE "user_map_progress" ADD COLUMN "great_balls" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "master_balls" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "perks" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "shop_offer" JSONB;

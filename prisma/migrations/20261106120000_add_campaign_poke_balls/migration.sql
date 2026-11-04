-- Capture attempts spend Poké Balls; a campaign starts with 2.
ALTER TABLE "user_map_progress" ADD COLUMN "poke_balls" INTEGER NOT NULL DEFAULT 2;

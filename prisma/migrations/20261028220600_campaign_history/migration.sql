CREATE TYPE "CampaignResult" AS ENUM ('VICTORY', 'ABANDONED');

ALTER TABLE "user_map_progress"
ADD COLUMN "party_data" JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE "campaign_history" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "map_id" TEXT NOT NULL,
    "result" "CampaignResult" NOT NULL,
    "party_data" JSONB NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "finished_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaign_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "campaign_history_user_id_finished_at_idx"
ON "campaign_history"("user_id", "finished_at");

ALTER TABLE "campaign_history"
ADD CONSTRAINT "campaign_history_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

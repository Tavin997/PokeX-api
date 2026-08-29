-- CreateTable
CREATE TABLE "pokemon" (
    "id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "base_experience" INTEGER,
    "height" INTEGER NOT NULL,
    "weight" INTEGER NOT NULL,
    "types" JSONB NOT NULL,
    "abilities" JSONB NOT NULL,
    "stats" JSONB NOT NULL,
    "sprite_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pokemon_pkey" PRIMARY KEY ("id")
);

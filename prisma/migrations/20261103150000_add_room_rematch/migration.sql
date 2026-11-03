-- AlterTable
ALTER TABLE "rooms" ADD COLUMN     "rematch_requested_by" TEXT[] DEFAULT ARRAY[]::TEXT[];


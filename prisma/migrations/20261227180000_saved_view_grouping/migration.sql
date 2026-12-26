-- ADR-0099 (FILT-12): a saved view remembers how its rows are grouped.
-- Nullable, no default and no backfill: null is the flat list every existing
-- view already shows.

-- CreateEnum
CREATE TYPE "SavedViewGroup" AS ENUM ('ASSIGNEE', 'PRIORITY');

-- AlterTable
ALTER TABLE "saved_views" ADD COLUMN "group" "SavedViewGroup";

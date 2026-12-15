-- In Review's default colour becomes violet, as Stitch 06 draws it
-- (backlog UI-50, approved by Arin 2026-12-15).
--
-- Data only, no DDL. Touches only rows still exactly as seeded: named
-- "In Review", category IN_REVIEW, colour amber. A status a team recoloured or
-- renamed is theirs and is left alone. `updatedBy` stays NULL: this is the
-- system, not a person. Safe to run twice; the second run matches nothing.
UPDATE "workflow_statuses"
SET "color" = 'violet',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "name" = 'In Review'
  AND "category" = 'IN_REVIEW'
  AND "color" = 'amber'
  AND "deletedAt" IS NULL;

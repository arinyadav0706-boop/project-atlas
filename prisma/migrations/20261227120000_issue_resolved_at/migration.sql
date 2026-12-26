-- ADR-0088: when an issue entered Done, so a list can ask "completed between
-- these days" (Home's Completed card, audit H-14). Null outside Done.
ALTER TABLE "issues" ADD COLUMN "resolvedAt" TIMESTAMP(3);

-- Backfill every issue now in Done, deleted ones too, so "set exactly when
-- Done" has no exceptions. Categories are read the way statusCategoryOf reads
-- them: `category`, else `status` (rows before 2026-08-22 hold the category
-- in `status`).
WITH moves AS (
  SELECT
    a."entityId" AS "issueId",
    a."createdAt" AS "at",
    COALESCE(a."afterData" ->> 'category', a."afterData" ->> 'status') AS "after",
    COALESCE(a."beforeData" ->> 'category', a."beforeData" ->> 'status') AS "before",
    ROW_NUMBER() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS "recency"
  FROM "audit_logs" AS a
  JOIN "issues" AS i ON i."id" = a."entityId" AND i."status" = 'DONE'
  WHERE a."entityType" = 'Issue' AND a."action" = 'ISSUE_STATUS_CHANGED'
),
resolved AS (
  SELECT
    latest."issueId",
    COALESCE(
      -- The last move into Done from another category. When history ends in
      -- Done that is where the current stretch began; later Done -> Done
      -- moves don't restart it.
      (
        SELECT MAX(m."at") FROM moves AS m
        WHERE m."issueId" = latest."issueId"
          AND m."after" = 'DONE'
          AND m."before" IS DISTINCT FROM 'DONE'
      ),
      -- History ends open, yet the issue is Done, and it never moved into
      -- Done: a status category change (not audited per issue) made it so,
      -- at or after this row. An earlier bound never pulls old work into
      -- "this week".
      CASE WHEN latest."after" IS DISTINCT FROM 'DONE' THEN latest."at" END
    ) AS "at"
  FROM moves AS latest
  WHERE latest."recency" = 1
)
-- No status history at all (created straight into Done, or older than the
-- history): its creation time.
UPDATE "issues" AS i
SET "resolvedAt" = COALESCE(r."at", i."createdAt")
FROM "issues" AS base
LEFT JOIN resolved AS r ON r."issueId" = base."id"
WHERE base."id" = i."id" AND i."status" = 'DONE';

CREATE INDEX "issues_projectId_resolvedAt_idx" ON "issues"("projectId", "resolvedAt");

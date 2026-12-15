-- Module 5 (issue page and drawer). Two nullable columns, no data lost.
--
-- 1. audit_logs.issueId (ADR-0061): the issue an event is about, so one
--    issue's Activity tab is one indexed read. Comment, attachment and
--    work-log rows name their own id in "entityId" and carry the issue only in
--    "afterData", which no index serves.
-- 2. attachments.commentId (ADR-0062): a file posted on a comment. It stays
--    the issue's file; deleting the comment row (never done by the app) would
--    only unlink it.

ALTER TABLE "audit_logs" ADD COLUMN "issueId" TEXT;
ALTER TABLE "attachments" ADD COLUMN "commentId" TEXT;

-- Backfill before the index exists, so the update doesn't maintain it row by
-- row. It copies a value each row already holds, so the trail's facts are
-- unchanged (13_admin BR-2). The same two sources AuditLogService uses for new
-- rows; anything else stays NULL. Safe to run twice.
UPDATE "audit_logs"
SET "issueId" = "entityId"
WHERE "entityType" = 'Issue'
  AND "issueId" IS NULL;

UPDATE "audit_logs"
SET "issueId" = "afterData"->>'issueId'
WHERE "entityType" IN ('Comment', 'Attachment', 'WorkLog')
  AND "issueId" IS NULL
  AND jsonb_typeof("afterData"->'issueId') = 'string';

-- Timesheet cells logged against an issue recorded only the timesheet, so
-- their issue comes from the work log itself.
UPDATE "audit_logs" a
SET "issueId" = w."issueId"
FROM "work_logs" w
WHERE a."entityType" = 'WorkLog'
  AND a."issueId" IS NULL
  AND a."entityId" = w."id"
  AND w."issueId" IS NOT NULL;

CREATE INDEX "audit_logs_issueId_createdAt_idx" ON "audit_logs"("issueId", "createdAt");
CREATE INDEX "attachments_commentId_idx" ON "attachments"("commentId");

ALTER TABLE "attachments" ADD CONSTRAINT "attachments_commentId_fkey"
  FOREIGN KEY ("commentId") REFERENCES "comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

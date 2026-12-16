-- ADR-0076: the issue a notification is about, and that issue's project, so
-- the Inbox can filter by project inside its keyset read. Nullable: timesheet
-- notifications have neither.
ALTER TABLE "notifications" ADD COLUMN "issueId" TEXT;
ALTER TABLE "notifications" ADD COLUMN "projectId" TEXT;

-- Every issue trigger writes entityType = 'ISSUE' with the issue as entityId;
-- no trigger writes COMMENT or SPRINT rows, so this covers all old rows.
UPDATE "notifications" AS n
SET "issueId" = i."id", "projectId" = i."projectId"
FROM "issues" AS i
WHERE n."entityType" = 'ISSUE' AND i."id" = n."entityId";

CREATE INDEX "notifications_userId_projectId_createdAt_id_idx" ON "notifications"("userId", "projectId", "createdAt", "id");

ALTER TABLE "notifications" ADD CONSTRAINT "notifications_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "issues"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

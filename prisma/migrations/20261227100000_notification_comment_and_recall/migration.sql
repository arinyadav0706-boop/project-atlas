-- ADR-0086 (backlog UX-14, UX-22).

-- 1. The comment that caused a MENTIONED or COMMENT_ADDED row, so the Inbox
-- and bell open the comment, not the top of the issue. Nullable and not
-- backfilled: an older row's message holds only a preview, which cannot name
-- its comment for certain, so older rows keep linking to the issue.
-- Comments are soft-deleted, so SET NULL only matters for a manual purge.
-- No index: the row reaches the comment by its primary key, never the reverse.
ALTER TABLE "notifications" ADD COLUMN "commentId" TEXT;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 2. The owner recalled a week (37 BR-25a): the approvers whose pending slots
-- were skipped are told. Not used in this migration, so ADD VALUE is safe here.
ALTER TYPE "NotificationType" ADD VALUE 'TIMESHEET_RECALLED';

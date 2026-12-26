-- ADR-0091: true burndown and committed-vs-completed velocity. A sprint's
-- committed scope is recorded when it starts and its outcome when it
-- completes; until now completing a sprint moved its unfinished issues out and
-- left nothing to say they had been committed.
CREATE TYPE "SprintScopeOutcome" AS ENUM ('DONE', 'CARRIED_OVER', 'REMOVED');

ALTER TABLE "sprints" ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "scopeSnapshotAt" TIMESTAMP(3),
ADD COLUMN     "scopeSnapshotLate" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "sprint_scope_issues" (
    "id" TEXT NOT NULL,
    "sprintId" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "committed" BOOLEAN NOT NULL,
    "storyPoints" INTEGER,
    "estimateMinutes" INTEGER,
    "outcome" "SprintScopeOutcome",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "sprint_scope_issues_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sprint_scope_issues_sprintId_issueId_key" ON "sprint_scope_issues"("sprintId", "issueId");

ALTER TABLE "sprint_scope_issues" ADD CONSTRAINT "sprint_scope_issues_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "sprints"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sprint_scope_issues" ADD CONSTRAINT "sprint_scope_issues_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill (ADR-0091 §5): a sprint running now gets its current contents as
-- its committed scope, marked late so the burndown says it was recorded today
-- rather than at its start. Completed sprints are left alone — what they
-- committed is gone, and they keep the v1 burndown with its note. Subtasks
-- are not scope (26_subtasks BR-5). Ids are random rather than cuids; the
-- column only needs uniqueness.
INSERT INTO "sprint_scope_issues" ("id", "sprintId", "issueId", "committed", "storyPoints", "estimateMinutes", "updatedAt")
SELECT gen_random_uuid()::text, i."sprintId", i."id", true, i."storyPoints", i."estimateMinutes", timezone('UTC', now())
FROM "issues" i
JOIN "sprints" s ON s."id" = i."sprintId"
WHERE s."status" = 'ACTIVE' AND s."deletedAt" IS NULL
  AND i."deletedAt" IS NULL AND i."type" <> 'SUBTASK';

UPDATE "sprints"
SET "scopeSnapshotAt" = timezone('UTC', now()), "scopeSnapshotLate" = true
WHERE "status" = 'ACTIVE' AND "deletedAt" IS NULL;

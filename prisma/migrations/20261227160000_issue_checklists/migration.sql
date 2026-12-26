-- ADR-0094 / 41_checklists.md: checklist items inside an issue. One list per
-- issue; items are steps, not issues (a step that needs an owner is a subtask).

-- CreateTable
CREATE TABLE "issue_checklist_items" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "text" VARCHAR(500) NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL,
    "doneById" TEXT,
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "issue_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "issue_checklist_items_issueId_position_idx" ON "issue_checklist_items"("issueId", "position");

-- CreateIndex
CREATE INDEX "issue_checklist_items_doneById_idx" ON "issue_checklist_items"("doneById");

-- AddForeignKey
ALTER TABLE "issue_checklist_items" ADD CONSTRAINT "issue_checklist_items_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issue_checklist_items" ADD CONSTRAINT "issue_checklist_items_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Not expressible in Prisma. A tick always says when (BR-6), and an item is
-- never blank (BR-4) -- both hold whoever writes the row.
ALTER TABLE "issue_checklist_items" ADD CONSTRAINT "issue_checklist_items_done_at_check"
  CHECK ("done" = ("doneAt" IS NOT NULL));
ALTER TABLE "issue_checklist_items" ADD CONSTRAINT "issue_checklist_items_text_check"
  CHECK (char_length(btrim("text")) > 0);

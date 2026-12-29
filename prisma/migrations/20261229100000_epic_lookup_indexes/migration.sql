-- ADR-0103 (PERF-34, PERF-35): index epic lookups.

-- An epic's children (Timeline roll-up, the epic's child list).
CREATE INDEX "issues_epicId_idx" ON "issues"("epicId");

-- A project's epics in picker order. Composite rather than partial: Prisma 5
-- can't declare a partial index, so one made here would read as drift.
CREATE INDEX "issues_projectId_type_createdAt_id_idx" ON "issues"("projectId", "type", "createdAt" DESC, "id" DESC);

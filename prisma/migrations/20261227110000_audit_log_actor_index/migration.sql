-- PERF-24: the audit log filtered by actor (13_admin BR-2a) reads one actor's
-- rows newest-first instead of walking the whole organization's trail through
-- (organizationId, createdAt). Additive only.
CREATE INDEX "audit_logs_organizationId_actorId_createdAt_idx" ON "audit_logs"("organizationId", "actorId", "createdAt");

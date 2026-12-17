-- ADR-0083: per-person capability grants (VIEW_TIME_REPORTS for non-admins)
-- and the index behind the approvals inbox's Decided list. Additive only.
CREATE TABLE "user_capability_grants" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "capability" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "user_capability_grants_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "user_capability_grants_userId_deletedAt_idx" ON "user_capability_grants"("userId", "deletedAt");
CREATE INDEX "user_capability_grants_organizationId_capability_deletedAt_idx" ON "user_capability_grants"("organizationId", "capability", "deletedAt");

-- One live grant per person and capability; revoked rows stay as history
-- (the labels/components pattern). Prisma can't express a partial unique.
CREATE UNIQUE INDEX "user_capability_grants_live_key" ON "user_capability_grants"("organizationId", "userId", "capability") WHERE "deletedAt" IS NULL;

CREATE INDEX "timesheet_approvals_approverId_decidedAt_id_idx" ON "timesheet_approvals"("approverId", "decidedAt" DESC, "id");

ALTER TABLE "user_capability_grants" ADD CONSTRAINT "user_capability_grants_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "user_capability_grants" ADD CONSTRAINT "user_capability_grants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

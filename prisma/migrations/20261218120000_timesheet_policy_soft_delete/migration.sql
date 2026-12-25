-- ADR-0084 §6: a scheduled policy change can be replaced or cancelled before it
-- takes effect. Additive; rows in force or past are never changed.

ALTER TABLE "timesheet_policies"
  ADD COLUMN "updatedAt" TIMESTAMP(3),
  ADD COLUMN "updatedBy" TEXT,
  ADD COLUMN "deletedAt" TIMESTAMP(3);

UPDATE "timesheet_policies" SET "updatedAt" = "createdAt" WHERE "updatedAt" IS NULL;

ALTER TABLE "timesheet_policies" ALTER COLUMN "updatedAt" SET NOT NULL;

-- One live row per organization and date; a cancelled row keeps its date.
DROP INDEX "timesheet_policies_organizationId_effectiveFrom_key";
CREATE UNIQUE INDEX "timesheet_policies_organizationId_effectiveFrom_live_key"
  ON "timesheet_policies" ("organizationId", "effectiveFrom")
  WHERE "deletedAt" IS NULL;
CREATE INDEX "timesheet_policies_organizationId_effectiveFrom_idx"
  ON "timesheet_policies" ("organizationId", "effectiveFrom");

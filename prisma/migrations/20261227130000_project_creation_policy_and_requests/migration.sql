-- Who can create projects, and project requests (ADR-0090). Purely additive:
-- every organization defaults to EVERYONE, today's behaviour.

-- CreateEnum
CREATE TYPE "ProjectCreationPolicy" AS ENUM ('EVERYONE', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "ProjectRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "NotificationEntityType" ADD VALUE 'PROJECT_REQUEST';

-- AlterEnum (Postgres 12+ allows several ADD VALUEs in one transaction; none
-- of the new values is used in this migration, which is the other rule.)
ALTER TYPE "NotificationType" ADD VALUE 'PROJECT_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'PROJECT_REQUEST_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE 'PROJECT_REQUEST_DECLINED';

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "projectCreationPolicy" "ProjectCreationPolicy" NOT NULL DEFAULT 'EVERYONE';

-- CreateTable
CREATE TABLE "project_requests" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT,
    "reason" TEXT NOT NULL,
    "status" "ProjectRequestStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "projectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "project_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_requests_projectId_key" ON "project_requests"("projectId");

-- CreateIndex
CREATE INDEX "project_requests_organizationId_status_createdAt_idx" ON "project_requests"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "project_requests_requesterId_status_createdAt_idx" ON "project_requests"("requesterId", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "project_requests" ADD CONSTRAINT "project_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_requests" ADD CONSTRAINT "project_requests_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_requests" ADD CONSTRAINT "project_requests_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_requests" ADD CONSTRAINT "project_requests_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;


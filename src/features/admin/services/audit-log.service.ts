import type { Actor } from "@/shared/types/actor";
import { AdminCapability, requireCapability } from "@/features/admin/authz/capabilities";
import { AuditLogRepository, type AuditLogInput } from "@/features/admin/repositories/audit-log.repository";
import type { AuditLogPageDto } from "@/features/admin/types/admin.types";
import type { AuditLogQuery } from "@/features/admin/validation/admin.schemas";

type JsonRecord = Record<string, unknown>;

// Other features depend on this service, never on AuditLogRepository
// directly (Feature Architecture §4 — cross-feature calls go through a
// service, not another feature's repository). The Prisma-specific JSON
// type stays inside the repository (Feature Architecture §2 — Prisma
// imported only in *.repository.ts files); this service's public shape is
// a plain JSON-compatible type.
/**
 * The issue an event is about, so one issue's Activity tab is one indexed read
 * (ADR-0061). Comment, attachment and work-log rows keep their own id in
 * entityId and name the issue in afterData. An event that names no issue
 * stays out of every issue's history, silently, so a new kind of issue event
 * needs a test that it shows there.
 */
export function issueIdOf(input: AuditLogInput): string | null {
  if (input.entityType === "Issue") return input.entityId;
  const named = input.afterData?.issueId;
  return typeof named === "string" && named.length > 0 ? named : null;
}

function withIssue(input: AuditLogInput): AuditLogInput {
  return { ...input, issueId: input.issueId ?? issueIdOf(input) };
}

export const AuditLogService = {
  record(input: AuditLogInput) {
    return AuditLogRepository.create(withIssue(input));
  },

  async recordMany(inputs: AuditLogInput[]) {
    if (inputs.length > 0) await AuditLogRepository.createMany(inputs.map(withIssue));
  },

  // The read path (13_admin.md BR-2, VIEW_AUDIT_LOG). Org-scoped (F-1),
  // filterable, paginated — never loads the whole trail at once.
  async list(actor: Actor, query: AuditLogQuery): Promise<AuditLogPageDto> {
    requireCapability(actor, AdminCapability.VIEW_AUDIT_LOG);

    const { rows, total } = await AuditLogRepository.list({
      organizationId: actor.organizationId,
      action: query.action,
      entityType: query.entityType,
      from: query.from,
      to: query.to,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });

    return {
      data: rows.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        beforeData: (row.beforeData as JsonRecord | null) ?? null,
        afterData: (row.afterData as JsonRecord | null) ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
      pagination: { page: query.page, pageSize: query.pageSize, total },
    };
  },
};

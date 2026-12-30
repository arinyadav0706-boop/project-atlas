import { LabelRepository } from "@/features/labels/repositories/label.repository";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { ConflictError, ForbiddenError, NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { elevate, canWriteContent } from "@/features/authorization/permission";
import {
  LABEL_PAGE_SIZE,
  LABEL_TABLE_SIZE,
  type LabelDto,
  type LabelListDto,
  type LabelTableDto,
} from "@/features/labels/types/label.types";
import type {
  CreateLabelInput,
  LabelListQuery,
  LabelTableQuery,
  UpdateLabelInput,
} from "@/features/labels/validation/label.schemas";

// Business rules: docs/02_Modules/17_labels.md. Governance model: ADR-0018.
// RBAC is expressed as policy functions so a Phase-2 lockdown (restrict creation
// to LEAD/ADMIN) is a one-line change here, not a refactor across the module.

// BR-1: any org member may create.
function canCreateLabel(): boolean {
  return true;
}

// BR-2: org ADMIN, or a LEAD of any project (trusted curator).
function canManageLabels(actor: Actor, isLeadAnywhere: boolean): boolean {
  return actor.orgRole === "ADMIN" || isLeadAnywhere;
}

// Resolve an issue to its project + the caller's write right, scoped to the org
// (F-1). Applying labels needs MEMBER/LEAD on the issue's project (VIEWER can't).
async function resolveIssueForWrite(actor: Actor, issueId: string) {
  const issue = await IssueRepository.findProjectId(issueId);
  if (!issue) throw new NotFoundError("Issue not found.");
  const context = await ProjectService.getContext(issue.projectId);
  if (!context || context.organizationId !== actor.organizationId) {
    throw new NotFoundError("Issue not found.");
  }
  if (context.status === "ARCHIVED") {
    throw new ConflictError("Archived projects are read-only.");
  }
  // Effective role: org admins are LEAD (ADR-0024).
  const role = elevate(actor, await ProjectService.getMemberRole(issue.projectId, actor.userId));
  if (!canWriteContent(role)) {
    throw new ForbiddenError("You need to be a project member to change labels.");
  }
  return { issue, context };
}

export const LabelService = {
  // Project Settings → Labels (BR-10, FILT-32): a management table, so every
  // label, one page at a time by name, with how many match.
  async table(actor: Actor, query: Partial<LabelTableQuery> = {}): Promise<LabelTableDto> {
    const pageSize = query.pageSize ?? LABEL_TABLE_SIZE;
    const q = query.q || undefined;
    const [total, isLeadAnywhere] = await Promise.all([
      LabelRepository.count(actor.organizationId, q),
      ProjectService.isLeadAnywhere(actor),
    ]);
    // Past the last page reads the last, as a deletion can leave one behind.
    const page = Math.min(Math.max(1, query.page ?? 1), Math.max(1, Math.ceil(total / pageSize)));
    const items = await LabelRepository.listPage(actor.organizationId, {
      q,
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return {
      items,
      total,
      page,
      pageSize,
      q: q ?? "",
      canCreate: canCreateLabel(),
      canManage: canManageLabels(actor, isLeadAnywhere),
    };
  },

  // The settings nav's label count (BR-10).
  count(actor: Actor): Promise<number> {
    return LabelRepository.count(actor.organizationId);
  },

  // These labels by id, as far as they are live labels of the organization:
  // names for what refers to labels without a picker's page in hand (the
  // automation rules, BR-9).
  async named(actor: Actor, ids: string[]): Promise<LabelDto[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    return LabelRepository.findManyByIds(actor.organizationId, unique);
  },

  // A first page for the pickers and Label filters, searched on the server
  // past it, the chosen ids named after it (BR-9, FILT-29).
  async page(actor: Actor, query: Partial<LabelListQuery> = {}): Promise<LabelListDto> {
    const take = query.take ?? LABEL_PAGE_SIZE;
    const q = query.q || undefined;
    const ids = query.ids ?? [];
    const [rows, exact, chosen, isLeadAnywhere] = await Promise.all([
      LabelRepository.listPage(actor.organizationId, { q, take: take + 1 }),
      // BR-3: the label of exactly these words is listed, so no picker offers
      // to create it again.
      q ? LabelRepository.findByNameCI(actor.organizationId, q) : Promise.resolve(null),
      ids.length > 0 ? LabelRepository.findManyByIds(actor.organizationId, ids) : Promise.resolve([]),
      ProjectService.isLeadAnywhere(actor),
    ]);
    const items: LabelDto[] = rows.slice(0, take);
    const shown = new Set(items.map((l) => l.id));
    // After the page, so the page itself reads as it always has.
    const extra = exact ? [{ id: exact.id, name: exact.name, color: exact.color }, ...chosen] : chosen;
    for (const label of extra) {
      if (shown.has(label.id)) continue;
      shown.add(label.id);
      items.push(label);
    }
    return {
      items,
      hasMore: rows.length > take,
      canCreate: canCreateLabel(),
      canManage: canManageLabels(actor, isLeadAnywhere),
    };
  },

  // BR-1 + BR-3: any member creates; case-insensitive dedup rejects `Bug` when
  // `bug` exists (the functional index is the race-proof backstop).
  async create(actor: Actor, input: CreateLabelInput): Promise<LabelDto> {
    const existing = await LabelRepository.findByNameCI(actor.organizationId, input.name);
    if (existing) {
      throw new ConflictError(`A label named "${existing.name}" already exists.`);
    }
    const label = await LabelRepository.create({
      organizationId: actor.organizationId,
      name: input.name,
      color: input.color,
      actorId: actor.userId,
    });
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "LABEL_CREATED",
      entityType: "Label",
      entityId: label.id,
      afterData: { name: label.name, color: label.color },
    });
    return label;
  },

  // BR-2: manage-gated. Renaming re-checks the case-insensitive uniqueness
  // (ignoring the label itself).
  async update(actor: Actor, labelId: string, input: UpdateLabelInput): Promise<LabelDto> {
    const existing = await LabelRepository.findById(labelId);
    if (!existing || existing.organizationId !== actor.organizationId) {
      throw new NotFoundError("Label not found.");
    }
    if (!canManageLabels(actor, await ProjectService.isLeadAnywhere(actor))) {
      throw new ForbiddenError("Only an admin or project lead can manage labels.");
    }
    if (input.name && input.name.toLowerCase() !== existing.name.toLowerCase()) {
      const clash = await LabelRepository.findByNameCI(actor.organizationId, input.name);
      if (clash && clash.id !== labelId) {
        throw new ConflictError(`A label named "${clash.name}" already exists.`);
      }
    }
    const label = await LabelRepository.update(labelId, {
      name: input.name,
      color: input.color,
      actorId: actor.userId,
    });
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "LABEL_UPDATED",
      entityType: "Label",
      entityId: labelId,
      beforeData: { name: existing.name, color: existing.color },
      afterData: { name: label.name, color: label.color },
    });
    return label;
  },

  // BR-2 + BR-6: manage-gated soft delete; detaches from issues.
  async delete(actor: Actor, labelId: string): Promise<void> {
    const existing = await LabelRepository.findById(labelId);
    if (!existing || existing.organizationId !== actor.organizationId) {
      throw new NotFoundError("Label not found.");
    }
    if (!canManageLabels(actor, await ProjectService.isLeadAnywhere(actor))) {
      throw new ForbiddenError("Only an admin or project lead can manage labels.");
    }
    await LabelRepository.softDelete(labelId, actor.userId);
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "LABEL_DELETED",
      entityType: "Label",
      entityId: labelId,
      beforeData: { name: existing.name },
    });
  },

  // Labels currently on an issue (read; org-scoped existence check).
  async listForIssue(actor: Actor, issueId: string): Promise<LabelDto[]> {
    const issue = await IssueRepository.findProjectId(issueId);
    if (!issue) throw new NotFoundError("Issue not found.");
    const context = await ProjectService.getContext(issue.projectId);
    if (!context || context.organizationId !== actor.organizationId) {
      throw new NotFoundError("Issue not found.");
    }
    return LabelRepository.listForIssue(issueId);
  },

  // BR-1: replace the issue's label set. Every id must be a live label in the
  // org (rejects cross-org/stale ids, F-1).
  async setForIssue(actor: Actor, issueId: string, labelIds: string[]): Promise<LabelDto[]> {
    const { issue } = await resolveIssueForWrite(actor, issueId);
    const unique = [...new Set(labelIds)];
    if (unique.length > 0) {
      const found = await LabelRepository.listByIds(actor.organizationId, unique);
      if (found.length !== unique.length) {
        throw new NotFoundError("One or more labels no longer exist.");
      }
    }
    await LabelRepository.setForIssue(issueId, unique, actor.userId);
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "ISSUE_LABELS_SET",
      entityType: "Issue",
      entityId: issue.id,
      afterData: { labelIds: unique },
    });
    return LabelRepository.listForIssue(issueId);
  },
};

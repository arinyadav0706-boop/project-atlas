import type { Actor } from "@/shared/types/actor";
import { IssueService } from "@/features/issues/services/issue.service";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import { SprintService } from "@/features/sprints/services/sprint.service";
import { CommentService } from "@/features/comments/services/comment.service";
import { AttachmentService } from "@/features/attachments/services/attachment.service";
import { LabelService } from "@/features/labels/services/label.service";
import { ComponentService } from "@/features/components/services/component.service";
import { WorkLogService } from "@/features/time-tracking/services/work-log.service";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { CodeIntegrationService } from "@/features/code-integration/services/code-integration.service";
import { ChecklistService } from "@/features/checklists/services/checklist.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { IssueDrawerDto } from "@/features/issues/types/issue-drawer.types";

/**
 * Everything the issue drawer shows, in one read (04_issues BR-15). The same
 * services the issue page calls, so the drawer can't see more than the page:
 * IssueService.get checks the caller may see the issue before anything else
 * is read, and every other read checks again on its own.
 */
export const IssueDrawerService = {
  async load(actor: Actor, projectId: string, key: string): Promise<IssueDrawerDto> {
    const row = await IssueRepository.findIdByKey(actor.organizationId, key);
    if (!row) throw new NotFoundError("Issue not found.");
    const issue = await IssueService.get(actor, row.id);
    // Keys are only unique within a project, and the drawer was opened from
    // this one: a key from another project is not this project's issue.
    if (issue.projectId !== projectId) throw new NotFoundError("Issue not found.");

    const [
      members,
      sprints,
      comments,
      attachments,
      labelCatalog,
      componentCatalog,
      labels,
      components,
      timeTracking,
      customFields,
      development,
      checklist,
    ] = await Promise.all([
      ProjectService.listMembers(actor, projectId),
      SprintService.list(actor, projectId),
      CommentService.list(actor, issue.id, { order: "newest" }),
      AttachmentService.list(actor, issue.id),
      LabelService.list(actor),
      ComponentService.list(actor, projectId),
      LabelService.listForIssue(actor, issue.id),
      ComponentService.listForIssue(actor, issue.id),
      WorkLogService.list(actor, issue.id, {}),
      CustomFieldService.forIssue(projectId, issue.id),
      CodeIntegrationService.summaryForIssue(actor, issue.id),
      ChecklistService.get(actor, issue.id),
    ]);

    return {
      issue,
      comments,
      attachments,
      labels,
      labelCatalog,
      components,
      componentCatalog,
      timeTracking,
      customFields,
      development,
      checklist,
      members: members.map((m) => ({
        userId: m.userId,
        name: m.name,
        avatarUrl: m.avatarUrl,
      })),
      sprints: sprints.map((s) => ({ id: s.id, name: s.name, status: s.status })),
    };
  },
};

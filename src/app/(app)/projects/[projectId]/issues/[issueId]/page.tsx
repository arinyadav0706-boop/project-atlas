import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { CommentService } from "@/features/comments/services/comment.service";
import { AttachmentService } from "@/features/attachments/services/attachment.service";
import { WorkLogService } from "@/features/time-tracking/services/work-log.service";
import { LabelService } from "@/features/labels/services/label.service";
import { ComponentService } from "@/features/components/services/component.service";
import { SprintService } from "@/features/sprints/services/sprint.service";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { CodeIntegrationService } from "@/features/code-integration/services/code-integration.service";
import { ChecklistService } from "@/features/checklists/services/checklist.service";
import { ChecklistProvider } from "@/features/checklists/components/checklist-provider";
import { ChecklistPanel } from "@/features/checklists/components/checklist-panel";
import { IssueClassification } from "@/features/issues/components/issue-classification";
import { IssueDescription } from "@/features/issues/components/issue-description";
import { SubtaskPanel } from "@/features/issues/components/subtask-panel";
import { IssuePageHeader } from "@/features/issues/components/detail/issue-page-header";
import { IssueTitle } from "@/features/issues/components/detail/issue-title";
import { IssuePageBody } from "@/features/issues/components/detail/issue-page-body";
import { IssueDetailsCard } from "@/features/issues/components/detail/issue-details-card";
import { IssueMetaCard } from "@/features/issues/components/detail/issue-meta-card";
import { EpicChildren } from "@/features/issues/components/detail/epic-children";
import { issueListSearch } from "@/features/issues/lib/issue-list-url";
import { readListQuery } from "@/features/issues/lib/issue-list-query";
import { LinkPanel } from "@/features/dependencies/components/link-panel";
import { DevelopmentPanel } from "@/features/code-integration/components/development-panel";
import { CommentsSection } from "@/features/comments/components/comments-section";
import { AttachmentsSection } from "@/features/attachments/components/attachments-section";
import { IssueCustomFields } from "@/features/custom-fields/components/issue-custom-fields";
import { Bleed } from "@/shared/components/layout/app-frame";
import { loadPageData } from "@/shared/lib/load-page-data";

// The issue page (Stitch 11, 04_issues BR-15). Its query string is the Issues
// list it was opened from, which the arrows walk (BR-14).
export default async function IssueDetailPage(props: {
  params: Promise<{ projectId: string; issueId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, raw] = await Promise.all([props.params, props.searchParams]);
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      search.append(key, v);
    }
  }
  // Re-written from what was parsed, so only list state travels on the arrows.
  const listSearch = issueListSearch(readListQuery(search));

  const [
    issue,
    project,
    members,
    sprints,
    comments,
    attachments,
    labelCatalog,
    componentCatalog,
    issueLabels,
    issueComponents,
    timeTracking,
    customFields,
    development,
    checklist,
  ] = await loadPageData(() =>
    Promise.all([
      IssueService.get(actor, params.issueId, { asPage: true }),
      ProjectService.get(actor, params.projectId),
      ProjectService.listMembers(actor, params.projectId),
      SprintService.list(actor, params.projectId),
      CommentService.list(actor, params.issueId, { order: "newest" }),
      AttachmentService.list(actor, params.issueId),
      LabelService.page(actor),
      ComponentService.list(actor, params.projectId),
      LabelService.listForIssue(actor, params.issueId),
      ComponentService.listForIssue(actor, params.issueId),
      WorkLogService.list(actor, params.issueId, {}),
      CustomFieldService.forIssue(params.projectId, params.issueId),
      CodeIntegrationService.summaryForIssue(actor, params.issueId),
      ChecklistService.get(actor, params.issueId),
    ]),
  );

  // A link with the wrong project (an issue moved, or a hand-edited URL) goes
  // to the issue's own project, so the pickers offer that project's people,
  // sprints and components.
  if (issue.projectId !== params.projectId) {
    redirect(`/projects/${issue.projectId}/issues/${issue.id}`);
  }

  const memberOptions = members.map((m) => ({ userId: m.userId, name: m.name }));
  const me = members.find((m) => m.userId === actor.userId);

  return (
    <Bleed fill={false}>
      <IssuePageHeader
        projectId={params.projectId}
        projectName={project.name}
        issue={issue}
        members={memberOptions}
        listSearch={listSearch}
      />
      <IssuePageBody
        issueId={issue.id}
        projectId={params.projectId}
        timeTracking={timeTracking}
        commentCount={comments.allCount}
        // Keyed: an element made here and placed among siblings on the client
        // is checked for a key there.
        sections={
          // The title's "3/7" chip and the Checklist section share one list.
          <ChecklistProvider key="sections" initial={checklist}>
            <IssueTitle key="title" issue={issue} />
            <IssueDescription key="description" issue={issue} />
            {/* The issue's own steps first, then what it was broken into. */}
            <ChecklistPanel key="checklist" projectId={params.projectId} />
            {issue.type === "EPIC" && (
              <EpicChildren
                key="children"
                projectId={params.projectId}
                epicId={issue.id}
                items={issue.children}
                total={issue.childCount}
                done={issue.childDoneCount}
                canAdd={issue.canEdit}
              />
            )}
            {/* Offered on every type that CAN parent one, even with none yet:
                the table is how people find out they can break work down. */}
            {issue.canHaveSubtasks && (
              <SubtaskPanel
                key="subtasks"
                projectId={params.projectId}
                parentId={issue.id}
                parentKey={issue.key}
                members={memberOptions}
                statuses={issue.allowedStatuses}
                subtasks={issue.subtasks}
                progress={issue.subtaskProgress}
                canEdit={issue.canEdit}
              />
            )}
            <LinkPanel
              key="links"
              issueId={issue.id}
              links={issue.links}
              canEdit={issue.canEdit}
            />
            <DevelopmentPanel
              key="development"
              issueId={issue.id}
              projectId={params.projectId}
              issueKey={issue.key}
              variant="page"
              initial={development}
            />
            <AttachmentsSection
              key="attachments"
              issueId={issue.id}
              initial={attachments}
            />
          </ChecklistProvider>
        }
        comments={
          <CommentsSection
            issueId={issue.id}
            projectId={params.projectId}
            initialPage={comments}
            viewer={me ? { name: me.name, avatarUrl: me.avatarUrl } : undefined}
            maxUploadBytes={attachments.maxUploadBytes}
          />
        }
        details={
          <IssueDetailsCard
            key="details"
            projectId={params.projectId}
            issue={issue}
            members={members.map((m) => ({
              userId: m.userId,
              name: m.name,
              avatarUrl: m.avatarUrl,
            }))}
            sprints={sprints.map((s) => ({ id: s.id, name: s.name, status: s.status }))}
            thisYear={new Date().getUTCFullYear()}
            classification={
              <IssueClassification
                key="classification"
                variant="rows"
                projectId={issue.projectId}
                issueId={issue.id}
                canWrite={issue.canEdit}
                initialLabels={issueLabels}
                labelCatalog={labelCatalog}
                initialComponents={issueComponents}
                componentCatalog={componentCatalog}
              />
            }
            customFields={
              customFields.length > 0 && (
                <IssueCustomFields
                  key="custom-fields"
                  variant="rows"
                  issueId={issue.id}
                  initial={customFields}
                  members={members.map((m) => ({
                    userId: m.userId,
                    name: m.name,
                    avatarUrl: m.avatarUrl,
                    email: m.email,
                  }))}
                  canEdit={issue.canEdit}
                />
              )
            }
          />
        }
        meta={
          <IssueMetaCard
            key="meta"
            createdAt={issue.createdAt}
            updatedAt={issue.updatedAt}
            resolvedAt={issue.resolvedAt ?? null}
            reporterName={issue.reporter?.name ?? null}
            thisYear={new Date().getUTCFullYear()}
          />
        }
      />
    </Bleed>
  );
}

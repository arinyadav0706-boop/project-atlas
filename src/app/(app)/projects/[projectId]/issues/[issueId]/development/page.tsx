import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { CodeIntegrationService } from "@/features/code-integration/services/code-integration.service";
import { codeLinkPageQuerySchema } from "@/features/code-integration/validation/code-integration.schemas";
import type { CodeLinkKindDto } from "@/features/code-integration/types/code-integration.types";
import { DevelopmentPageHeader } from "@/features/code-integration/components/development-page-header";
import { DevelopmentViewAll } from "@/features/code-integration/components/development-view-all";
import { kindFromParam } from "@/features/code-integration/components/code-link-format";
import { Bleed } from "@/shared/components/layout/app-frame";
import { loadPageData } from "@/shared/lib/load-page-data";

// "View all development" (34_code_integration BR-16; Stitch 11b).

export default async function IssueDevelopmentPage(props: {
  params: Promise<{ projectId: string; issueId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, searchParams] = await Promise.all([props.params, props.searchParams]);
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const [issue, project, summary] = await loadPageData(() =>
    Promise.all([
      IssueService.get(actor, params.issueId, { asPage: true }),
      ProjectService.get(actor, params.projectId),
      CodeIntegrationService.summaryForIssue(actor, params.issueId),
    ]),
  );
  // An issue reached under another project's URL: send it home rather than
  // render it under the wrong project's header.
  if (issue.projectId !== params.projectId) {
    redirect(`/projects/${issue.projectId}/issues/${issue.id}/development`);
  }

  const tab = typeof searchParams.tab === "string" ? searchParams.tab : undefined;
  // Without a tab (the panel's "View all development"), open the first kind
  // that has something, in the panel's own order.
  const kind: CodeLinkKindDto =
    kindFromParam(tab) ??
    (["MERGE_REQUEST", "BRANCH", "COMMIT"] as const).find((k) => summary.counts[k] > 0) ??
    "COMMIT";
  const firstPage = await loadPageData(() =>
    CodeIntegrationService.pageForIssue(
      actor,
      params.issueId,
      codeLinkPageQuerySchema.parse({ kind }),
    ),
  );

  return (
    <Bleed fill={false} className="pb-10">
      <DevelopmentPageHeader
        projectId={params.projectId}
        projectName={project.name}
        issueId={issue.id}
        issueKey={issue.key}
        issueTitle={issue.title}
      />
      <div className="px-8">
        <DevelopmentViewAll
          key={kind}
          issueId={issue.id}
          issueKey={issue.key}
          counts={summary.counts}
          initialKind={kind}
          initialPage={firstPage}
        />
      </div>
    </Bleed>
  );
}

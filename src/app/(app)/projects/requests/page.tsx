// Requests change as reviewers answer them — never serve a stale list.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { canReviewProjectRequests } from "@/features/projects/lib/project-creation";
import { ProjectRequestService } from "@/features/projects/services/project-request.service";
import { ProjectRequestsView } from "@/features/projects/components/project-requests-view";
import { projectRequestListQuerySchema } from "@/features/projects/validation/project-request.schemas";
import { PageShell } from "@/shared/components/ui/page-shell";

export const metadata: Metadata = { title: "Project requests · EAGLES" };

// 03_projects §UI "Project requests" (ADR-0090). Under Projects, not Admin:
// reviewers include members granted CREATE_PROJECTS, who have no Admin gear.
export default async function ProjectRequestsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const params = await props.searchParams;
  const first = (name: string) => {
    const value = params[name];
    return Array.isArray(value) ? value[0] : value;
  };
  const canReview = canReviewProjectRequests(actor);
  // Reviewers land on what waits for them; a requester only has their own.
  const view = canReview && first("view") !== "mine" ? "review" : "mine";
  const parsed = projectRequestListQuerySchema.safeParse({
    view,
    status: first("status") ?? (view === "review" ? "PENDING" : undefined),
    page: first("page"),
    pageSize: first("pageSize"),
  });
  const query = parsed.success ? parsed.data : projectRequestListQuerySchema.parse({ view });
  let page = await ProjectRequestService.list(actor, query);
  // The last row of the last page was just answered: show the page before.
  const last = Math.max(1, Math.ceil(page.pagination.total / query.pageSize));
  if (query.page > last) page = await ProjectRequestService.list(actor, { ...query, page: last });

  return (
    <PageShell>
      <ProjectRequestsView
        page={page}
        view={query.view}
        status={query.status ?? null}
        canReview={canReview}
        currentUserId={actor.userId}
      />
    </PageShell>
  );
}

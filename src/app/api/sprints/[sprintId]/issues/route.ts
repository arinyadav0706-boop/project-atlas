import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { SprintService } from "@/features/sprints/services/sprint.service";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";

type Params = { params: Promise<{ sprintId: string }> };

// GET /api/sprints/{sprintId}/issues?<IssueFilter>&cursor=&take= — one page of
// a sprint's issues by rank (07_sprint BR-13): a section's Show more and pages,
// and the complete dialog's open issues (`openOnly=true`, BR-15).
export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const url = request.nextUrl.searchParams;
    const takeParam = url.get("take");
    const take = takeParam ? Number(takeParam) : undefined;
    return NextResponse.json(
      await SprintService.listIssues(actor, params.sprintId, parseIssueFilter(url), {
        cursor: url.get("cursor") ?? undefined,
        take: take !== undefined && Number.isFinite(take) ? take : undefined,
      }),
    );
  });
}

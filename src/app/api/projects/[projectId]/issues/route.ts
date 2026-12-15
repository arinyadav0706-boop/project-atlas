import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import {
  requireActor,
  requireMutationActor,
} from "@/features/authentication/services/actor.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { createIssueSchema } from "@/features/issues/validation/issue.schemas";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { projectIssueSort } from "@/features/issues/validation/issue-sort.schemas";

type Params = { params: Promise<{ projectId: string }> };

// GET — one page of the project's issues under the shared filter
// (04_issues BR-10). `statusId` narrows to one workflow status: how each
// group on the Issues page fetches its next page.
export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const url = request.nextUrl.searchParams;
    const takeParam = url.get("take");
    // An unknown sort falls back to the team's order rather than failing: a
    // stale link should still open the list.
    const sort = projectIssueSort.safeParse(url.get("sort"));
    return NextResponse.json(
      await IssueService.list(actor, params.projectId, {
        filter: parseIssueFilter(url),
        statusId: url.get("statusId")?.trim() || undefined,
        sort: sort.success ? sort.data : undefined,
        cursor: url.get("cursor") ?? undefined,
        take: takeParam ? Number(takeParam) : undefined,
      }),
    );
  });
}

export async function POST(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = createIssueSchema.parse(await request.json());
    const issue = await IssueService.create(actor, params.projectId, input);
    return NextResponse.json(issue, { status: 201 });
  });
}

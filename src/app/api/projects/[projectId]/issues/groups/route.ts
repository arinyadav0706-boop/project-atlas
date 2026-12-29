import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { readListQuery } from "@/features/issues/lib/issue-list-query";
import { issueKeyedGroupsQuerySchema } from "@/features/issues/validation/issue.schemas";
import { PAGE_SIZE_OPTIONS } from "@/shared/lib/pagination";

type Params = { params: Promise<{ projectId: string }> };

// GET — the project's Issues page grouped by assignee or priority, from
// `groupOffset` on (04_issues BR-19, FILT-14): "Show more groups" reads the
// next batch in the order the page drew the first. Takes the page's own query
// string, read by the page's own parser, so the batch can't answer a
// different question from the groups above it.
export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const url = request.nextUrl.searchParams;
    const { filter, statusId, sort, group } = readListQuery(url);
    const { by, groupOffset } = issueKeyedGroupsQuerySchema.parse({
      by: group,
      groupOffset: url.get("groupOffset") ?? undefined,
    });
    const takeParam = url.get("take");
    return NextResponse.json(
      await IssueService.listGroupedBy(actor, params.projectId, {
        by,
        filter,
        statusId,
        sort,
        take: takeParam ? Number(takeParam) : PAGE_SIZE_OPTIONS[0],
        groupOffset,
      }),
    );
  });
}

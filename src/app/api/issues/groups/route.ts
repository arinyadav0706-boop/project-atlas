import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { issueGroupsQuerySchema, savedViewSort } from "@/features/saved-views/validation/saved-view.schemas";
import { DEFAULT_SORT } from "@/features/saved-views/types/saved-view.types";

// GET /api/issues/groups?<IssueFilter>&by=&sort=&take=&groupOffset= — the
// cross-project list grouped by assignee or priority (22_saved_views BR-21,
// ADR-0099); `groupOffset` reads the next batch of groups (FILT-14). Scope as
// GET /api/issues: resolved in the service, never taken from the request.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const url = request.nextUrl.searchParams;
    const filter = parseIssueFilter(url);
    const { by, groupOffset } = issueGroupsQuerySchema.parse({
      by: url.get("by") ?? undefined,
      groupOffset: url.get("groupOffset") ?? undefined,
    });
    const sort = savedViewSort.safeParse(url.get("sort"));
    const takeParam = url.get("take");
    return NextResponse.json(
      await SavedViewService.queryGroups(actor, filter, by, sort.success ? sort.data : DEFAULT_SORT, {
        take: takeParam ? Number(takeParam) : undefined,
        groupOffset,
      }),
    );
  });
}

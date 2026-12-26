import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { issueGroupsQuerySchema, savedViewSort } from "@/features/saved-views/validation/saved-view.schemas";
import { DEFAULT_SORT } from "@/features/saved-views/types/saved-view.types";

// GET /api/issues/groups/page?<IssueFilter>&by=&key=&sort=&cursor=&take= — the
// next page of one group (ADR-0099), over the scope its count was read in.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const url = request.nextUrl.searchParams;
    const filter = parseIssueFilter(url);
    const query = issueGroupsQuerySchema.required({ key: true }).parse({
      by: url.get("by") ?? undefined,
      key: url.get("key") ?? undefined,
    });
    const sort = savedViewSort.safeParse(url.get("sort"));
    const takeParam = url.get("take");
    return NextResponse.json(
      await SavedViewService.queryGroupPage(actor, filter, query.by, query.key, sort.success ? sort.data : DEFAULT_SORT, {
        cursor: url.get("cursor") ?? undefined,
        take: takeParam ? Number(takeParam) : undefined,
      }),
    );
  });
}

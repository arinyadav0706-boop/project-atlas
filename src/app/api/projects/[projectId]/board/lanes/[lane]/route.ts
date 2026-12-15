import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { BoardService } from "@/features/board/services/board.service";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { parseBoardView, parseLane } from "@/features/board/validation/board.schemas";
import { ValidationError } from "@/shared/lib/errors";

type Params = { params: Promise<{ projectId: string; lane: string }> };

// GET /api/projects/{projectId}/board/lanes/{lane}?group=&sort=&<BoardFilter>
// — one swimlane's columns, opened after the board loaded (05_board BR-11).
export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const q = request.nextUrl.searchParams;
    const filter = parseIssueFilter(q);
    const { sort, group } = parseBoardView(q);
    if (group === "NONE") throw new ValidationError("A lane needs a group.");
    const key = parseLane(group, decodeURIComponent(params.lane));
    return NextResponse.json(
      await BoardService.getLane(actor, params.projectId, { group, key }, filter, sort),
    );
  });
}

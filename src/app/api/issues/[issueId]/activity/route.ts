import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { IssueActivityService } from "@/features/issues/services/issue-activity.service";
import { issueActivityQuerySchema } from "@/features/issues/validation/issue-activity.schemas";

type Params = { params: Promise<{ issueId: string }> };

// GET /api/issues/{issueId}/activity — the issue's history, newest first
// (04_issues BR-13, ADR-0061). Anyone who can see the issue may read it.
export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const url = request.nextUrl.searchParams;
    const query = issueActivityQuerySchema.parse({
      type: url.get("type") ?? undefined,
      cursor: url.get("cursor") ?? undefined,
      limit: url.get("limit") ?? undefined,
    });
    return NextResponse.json(
      await IssueActivityService.list(actor, params.issueId, query),
    );
  });
}

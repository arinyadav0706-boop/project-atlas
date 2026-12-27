import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { readListQuery } from "@/features/issues/lib/issue-list-query";
import { ValidationError } from "@/shared/lib/errors";

type Params = { params: Promise<{ projectId: string }> };

// GET — previous and next issue in a project Issues list, and the position
// (04_issues BR-14). Takes the Issues page's own query string plus `issueId`,
// read by the page's own parsers, so the two can't drift.
export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const url = request.nextUrl.searchParams;
    const issueId = url.get("issueId")?.trim();
    if (!issueId) throw new ValidationError("issueId is required.");
    const { filter, statusId, sort, group } = readListQuery(url);
    return NextResponse.json(
      await IssueService.neighbours(actor, params.projectId, issueId, { filter, statusId, sort, group }),
    );
  });
}

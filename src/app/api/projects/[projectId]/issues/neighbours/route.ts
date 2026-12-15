import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { readListExtras } from "@/features/issues/lib/issue-list-url";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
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
    const extras = readListExtras(url);
    return NextResponse.json(
      await IssueService.neighbours(actor, params.projectId, issueId, {
        filter: readFilter(url),
        statusId: extras.statusId,
        sort: extras.sort,
        group: extras.group,
      }),
    );
  });
}

/** As the Issues page reads it: a malformed value means unfiltered, so the arrows match the page. */
function readFilter(search: URLSearchParams): IssueFilter {
  try {
    return parseIssueFilter(search);
  } catch {
    return {};
  }
}

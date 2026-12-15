import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { CodeIntegrationService } from "@/features/code-integration/services/code-integration.service";
import {
  CODE_LINK_PAGE_PARAMS,
  codeLinkPageQuerySchema,
} from "@/features/code-integration/validation/code-integration.schemas";

// An issue's code links (34_code_integration BR-13, BR-16). The visibility
// check lives in the service (BR-18), so neither shape can skip it.

type Params = { params: Promise<{ issueId: string }> };

export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const search = request.nextUrl.searchParams;
    // No paging parameter keeps the original bare array, which the
    // Development panel still reads.
    if (!CODE_LINK_PAGE_PARAMS.some((name) => search.has(name))) {
      return NextResponse.json(
        await CodeIntegrationService.linksForIssue(actor, params.issueId),
      );
    }
    const query = codeLinkPageQuerySchema.parse(Object.fromEntries(search));
    return NextResponse.json(
      await CodeIntegrationService.pageForIssue(actor, params.issueId, query),
    );
  });
}

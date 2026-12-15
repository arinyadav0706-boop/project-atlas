import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { CodeIntegrationService } from "@/features/code-integration/services/code-integration.service";

// The Development panel's bounded read (34_code_integration BR-16).

type Params = { params: Promise<{ issueId: string }> };

export async function GET(_request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    return NextResponse.json(
      await CodeIntegrationService.summaryForIssue(actor, params.issueId),
    );
  });
}

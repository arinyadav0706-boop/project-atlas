import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { IssueDrawerService } from "@/features/issues/services/issue-drawer.service";
import { ValidationError } from "@/shared/lib/errors";

type Params = { params: Promise<{ projectId: string }> };

// GET — everything the issue drawer shows, looked up by the key in the host
// page's `?issue=` (04_issues BR-15). Reads only.
export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const key = request.nextUrl.searchParams.get("key")?.trim();
    if (!key) throw new ValidationError("key is required.");
    if (key.length > 64) throw new ValidationError("key is too long.");
    return NextResponse.json(await IssueDrawerService.load(actor, params.projectId, key));
  });
}

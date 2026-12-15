import { NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { IssueWatchService } from "@/features/issues/services/issue-watch.service";

type Params = { params: Promise<{ issueId: string }> };

// GET — who watches the issue, and whether the caller does (ADR-0063).
export async function GET(_request: Request, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    return NextResponse.json(await IssueWatchService.get(actor, params.issueId));
  });
}

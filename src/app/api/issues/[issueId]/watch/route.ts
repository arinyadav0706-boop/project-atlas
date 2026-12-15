import { NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { IssueWatchService } from "@/features/issues/services/issue-watch.service";

type Params = { params: Promise<{ issueId: string }> };

// PUT watches the issue, DELETE stops watching it; both idempotent (ADR-0063).
export async function PUT(_request: Request, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    return NextResponse.json(await IssueWatchService.set(actor, params.issueId, true));
  });
}

export async function DELETE(_request: Request, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    return NextResponse.json(await IssueWatchService.set(actor, params.issueId, false));
  });
}

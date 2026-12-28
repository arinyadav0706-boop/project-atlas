import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import {
  requireActor,
  requireMutationActor,
} from "@/features/authentication/services/actor.service";
import { ChecklistService } from "@/features/checklists/services/checklist.service";
import {
  createChecklistItemSchema,
  createChecklistItemsSchema,
} from "@/features/checklists/validation/checklist.schemas";

// One issue's checklist (41_checklists.md §4, ADR-0094).

type Params = { params: Promise<{ issueId: string }> };

export async function GET(_request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    return NextResponse.json(await ChecklistService.get(actor, params.issueId));
  });
}

export async function POST(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const body: unknown = await request.json();
    // `{ texts }` adds several items at once (SUB-11); `{ text }` adds one.
    const checklist =
      typeof body === "object" && body !== null && "texts" in body
        ? await ChecklistService.addMany(actor, params.issueId, createChecklistItemsSchema.parse(body))
        : await ChecklistService.add(actor, params.issueId, createChecklistItemSchema.parse(body));
    return NextResponse.json(checklist, { status: 201 });
  });
}

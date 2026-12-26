import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { ChecklistService } from "@/features/checklists/services/checklist.service";
import { updateChecklistItemSchema } from "@/features/checklists/validation/checklist.schemas";

// One checklist item (41_checklists.md §4). Addressed by the item's id: the
// issue is read from the row, so a caller can't pair an item with an issue it
// doesn't belong to.

type Params = { params: Promise<{ itemId: string }> };

export async function PATCH(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = updateChecklistItemSchema.parse(await request.json());
    return NextResponse.json(await ChecklistService.update(actor, params.itemId, input));
  });
}

// 200 with the list rather than 204: the client redraws from the answer.
export async function DELETE(_request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    return NextResponse.json(await ChecklistService.remove(actor, params.itemId));
  });
}

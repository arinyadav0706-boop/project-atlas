import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { ChecklistService } from "@/features/checklists/services/checklist.service";
import { moveChecklistItemSchema } from "@/features/checklists/validation/checklist.schemas";

// Reorder a checklist item (41_checklists.md BR-7).

type Params = { params: Promise<{ itemId: string }> };

export async function POST(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = moveChecklistItemSchema.parse(await request.json());
    return NextResponse.json(await ChecklistService.move(actor, params.itemId, input));
  });
}

import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { ChecklistService } from "@/features/checklists/services/checklist.service";

// Turn a checklist item into a subtask (41_checklists.md BR-9). 201: a new
// issue exists afterwards.

type Params = { params: Promise<{ itemId: string }> };

export async function POST(_request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    return NextResponse.json(await ChecklistService.convert(actor, params.itemId), {
      status: 201,
    });
  });
}

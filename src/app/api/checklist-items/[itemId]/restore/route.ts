import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { ChecklistService } from "@/features/checklists/services/checklist.service";

// Undo a checklist delete (41_checklists.md BR-8).

type Params = { params: Promise<{ itemId: string }> };

export async function POST(_request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    return NextResponse.json(await ChecklistService.restore(actor, params.itemId));
  });
}

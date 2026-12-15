import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { BulkDeleteService } from "@/features/bulk-edit/services/bulk-delete.service";
import { bulkDeleteSchema } from "@/features/bulk-edit/validation/bulk-edit.schemas";

// POST /api/issues/bulk/delete — soft-delete a selection (23_bulk_edit BR-15).
// 200 when the request is well-formed; the per-issue outcomes are in the body.
export async function POST(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = bulkDeleteSchema.parse(await request.json());
    return NextResponse.json(await BulkDeleteService.apply(actor, input));
  });
}

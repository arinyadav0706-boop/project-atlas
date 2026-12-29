import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import {
  requireActor,
  requireMutationActor,
} from "@/features/authentication/services/actor.service";
import { LabelService } from "@/features/labels/services/label.service";
import { createLabelSchema, labelListQuerySchema } from "@/features/labels/validation/label.schemas";

// GET /api/labels?q=&take=&ids= — a page of the org's labels, plus the
// viewer's create/manage rights (17_labels BR-9). POST — create a label (any
// member, BR-1).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = labelListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(await LabelService.page(actor, query));
  });
}

export async function POST(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = createLabelSchema.parse(await request.json());
    return NextResponse.json(await LabelService.create(actor, input), { status: 201 });
  });
}

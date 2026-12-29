import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import {
  createSavedViewSchema,
  savedViewListQuerySchema,
} from "@/features/saved-views/validation/saved-view.schemas";

// GET  /api/saved-views?q=&take= — a page of the caller's views plus
// everything shared, by name, with a count and the names its filters need
// (BR-4, BR-16a). POST /api/saved-views — create one. 409 on a duplicate name
// (BR-10).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = savedViewListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(await SavedViewService.listPage(actor, query));
  });
}

export async function POST(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const input = createSavedViewSchema.parse(await request.json());
    return NextResponse.json(await SavedViewService.create(actor, input), { status: 201 });
  });
}

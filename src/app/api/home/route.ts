import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { HomeService } from "@/features/home/services/home.service";
import { parsePeriod } from "@/features/home/lib/home-period";

// GET /api/home?period=week|sprint|30d — the composed Home payload (ADR-0067,
// 02_home.md). The server-rendered page streams panels individually; this
// returns the whole HomeDto for client refetch / future clients. An unknown
// period falls back to "week", like the page's own URL.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const period = parsePeriod(request.nextUrl.searchParams.get("period"));
    return NextResponse.json(await HomeService.getHome(actor, period));
  });
}

import { NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { SearchService } from "@/features/search/services/search.service";
import { enforceRateLimit, RateLimitRules } from "@/shared/lib/rate-limit";

// GET /api/search/recent — the palette's empty query: the caller's recent
// issues and projects, newest first (12_search BR-10, ADR-0077).
export async function GET() {
  return handleRoute(async () => {
    const actor = await requireActor();
    await enforceRateLimit("search", actor.userId, RateLimitRules.search);
    return NextResponse.json(await SearchService.recent(actor));
  });
}

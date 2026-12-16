import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { SearchService } from "@/features/search/services/search.service";
import { searchQuerySchema } from "@/features/search/validation/search.schemas";
import { enforceRateLimit, RateLimitRules } from "@/shared/lib/rate-limit";

// GET /api/search?q= — issues and projects in the caller's org, and the people
// they may see, with capped counts (12_search.md, ADR-0021, ADR-0077). Any
// authenticated member may call it.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    // Throttle the expensive FTS path per user (ADR-0028).
    await enforceRateLimit("search", actor.userId, RateLimitRules.search);
    const { q } = searchQuerySchema.parse({
      q: request.nextUrl.searchParams.get("q") ?? "",
    });
    return NextResponse.json(await SearchService.search(actor, q));
  });
}

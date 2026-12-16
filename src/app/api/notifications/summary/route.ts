import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { NotificationService } from "@/features/notifications/services/notification.service";
import { notificationSummaryQuerySchema } from "@/features/notifications/validation/notification.schemas";

// GET /api/notifications/summary?since= — the Inbox's counts per tab, type and
// project for one window, plus every unread (ADR-0076, BR-7).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const { since } = notificationSummaryQuerySchema.parse({
      since: request.nextUrl.searchParams.get("since") ?? undefined,
    });
    return NextResponse.json(await NotificationService.summary(actor, since));
  });
}

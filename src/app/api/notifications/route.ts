import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { NotificationService } from "@/features/notifications/services/notification.service";
import { parseNotificationListQuery } from "@/features/notifications/validation/notification.schemas";

// GET /api/notifications?cursor=&take=&view=&projectId=&since= — the current
// user's notifications, newest first, keyset-paginated, with the unread count
// (10_notifications.md, ADR-0076).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = parseNotificationListQuery(request.nextUrl.searchParams);
    return NextResponse.json(await NotificationService.list(actor, query));
  });
}

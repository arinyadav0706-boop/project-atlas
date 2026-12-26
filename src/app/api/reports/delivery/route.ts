import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { DeliveryService } from "@/features/reports/services/delivery.service";
import { parseDeliveryQuery } from "@/features/reports/validation/delivery.schemas";

// GET /api/reports/delivery?weeks=&projectId=&teamId= — throughput, cycle time
// and the status rollup across every active project (11_reports BR-10).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = parseDeliveryQuery(request.nextUrl.searchParams);
    return NextResponse.json(await DeliveryService.get(actor, query));
  });
}

import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor, requireMutationActor } from "@/features/authentication/services/actor.service";
import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { clientInputSchema, clientsQuerySchema } from "@/features/timesheets/validation/timesheet-admin.schemas";

// Admin → Timesheets → Clients (39 §4), keyset-paginated.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = clientsQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(await TimesheetAdminService.clients(actor, query));
  });
}

export async function POST(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = clientInputSchema.parse(await request.json());
    return NextResponse.json(await TimesheetAdminService.createClient(actor, input), { status: 201 });
  });
}

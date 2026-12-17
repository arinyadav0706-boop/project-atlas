import { NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { UserManagementService } from "@/features/user-management/services/user-management.service";

type Params = { params: Promise<{ userId: string; capability: string }> };

// PUT /api/admin/users/{userId}/capabilities/{capability} — grant an
// allow-listed capability (MANAGE_USERS, ADR-0083 §1). The service checks the
// permission before the value, so a non-admin learns nothing from a 422.
export async function PUT(_request: Request, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    return NextResponse.json(
      await UserManagementService.grantCapability(actor, params.userId, params.capability),
    );
  });
}

// DELETE …/capabilities/{capability} — revoke (idempotent soft delete).
export async function DELETE(_request: Request, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    return NextResponse.json(
      await UserManagementService.revokeCapability(actor, params.userId, params.capability),
    );
  });
}

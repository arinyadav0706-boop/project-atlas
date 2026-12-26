import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { WebhookService } from "@/features/public-api/services/webhook.service";

type Params = { params: Promise<{ webhookId: string; deliveryId: string }> };

// 33_public_api BR-16, ADR-0087. No body; the service checks the role, the
// tenant and the per-webhook rate limit.
export async function POST(_request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    return NextResponse.json(
      await WebhookService.redeliver(actor, params.webhookId, params.deliveryId),
      { status: 201 },
    );
  });
}

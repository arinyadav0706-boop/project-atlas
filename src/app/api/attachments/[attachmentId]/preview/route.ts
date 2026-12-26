import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { AttachmentService } from "@/features/attachments/services/attachment.service";
import { fileResponseHeaders } from "@/features/attachments/validation/attachment-preview.rules";

type Params = { params: Promise<{ attachmentId: string }> };

// GET /api/attachments/{attachmentId}/preview — the viewer's and the image
// tile's source (09_attachments BR-8–BR-11, ADR-0089). Same RBAC as download.
// Proxied rather than a provider's signed URL so these response headers —
// inline only for verified raster images and PDF, nosniff, a sandboxing CSP —
// are ours on every storage provider.
export async function GET(_request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const { fileName, mode, body } = await AttachmentService.preview(actor, params.attachmentId);
    return new NextResponse(new Uint8Array(body), {
      headers: fileResponseHeaders(mode, fileName, body.byteLength),
    });
  });
}

import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { AttachmentService } from "@/features/attachments/services/attachment.service";
import { fileResponseHeaders } from "@/features/attachments/validation/attachment-preview.rules";

type Params = { params: Promise<{ attachmentId: string }> };

// GET /api/attachments/{attachmentId}/download — RBAC-gated proxy of the blob
// bytes (BR-5, ADR-0017). No public URL is ever exposed; every download passes
// through the service's tenant + role check.
export async function GET(_request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();

    const { fileName, mimeType, body } = await AttachmentService.download(
      actor,
      params.attachmentId,
    );
    // Always `attachment` (never rendered on our origin), with nosniff and a
    // sandboxing CSP in case a browser opens it anyway (BR-10).
    return new NextResponse(new Uint8Array(body), {
      headers: fileResponseHeaders(
        { inline: false, contentType: mimeType },
        fileName,
        body.byteLength,
      ),
    });
  });
}

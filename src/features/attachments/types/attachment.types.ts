// DTOs returned to the client — never the raw Prisma model.

export interface AttachmentUploaderDto {
  id: string;
  name: string;
  avatarUrl: string | null;
}

// The attachment shape. Designed to grow (ADR-0017): future `scanStatus`,
// `previewUrl`, `hash`, `version` are optional additions that won't break clients.
export interface AttachmentDto {
  id: string;
  issueId: string;
  // Set when the file was posted on a comment (09_attachments BR-7). It is
  // still listed with the issue's files either way.
  commentId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: AttachmentUploaderDto;
  createdAt: string;
  // Download is always via the RBAC-gated route (never a public URL).
  downloadUrl: string;
  // Set when the name and stored type say the browser may show it (a raster
  // image or a PDF, 09_attachments BR-8). The preview route re-checks the
  // bytes, so this is an offer, not a promise: null means "no preview".
  previewKind: "image" | "pdf" | null;
  previewUrl: string | null;
  // The viewer's rights on this attachment, resolved server-side.
  canDelete: boolean;
}

export interface AttachmentListDto {
  items: AttachmentDto[];
  // Whether the viewer may upload (MEMBER/LEAD on a non-archived project).
  canUpload: boolean;
  // Per-file upload ceiling in bytes, resolved server-side (config-driven). The
  // client uses it for the label + an instant pre-check; the server still
  // enforces it as the security boundary.
  maxUploadBytes: number;
}

# Module: Attachments

**Status:** v2.2 · **Owner:** Founding CTO · **Last Updated:** 2026-12-26
· **Decisions:** ADR-0004 (storage portability), ADR-0017 (attachments/storage architecture),
ADR-0089 (preview and Undo)

## Overview

File upload/download on issues, stored via the provider-agnostic **`StorageAdapter`**
seam (ADR-0004/0017). Two adapters ship behind one interface: a **`LocalStorageAdapter`**
(disk; dev + self-hosted default, and the one tests exercise) and a
**`SupabaseStorageAdapter`** (SaaS); the concrete one is picked by `STORAGE_PROVIDER`.
Adding S3/GCS/Azure later is one new class — no feature-code change. The MVP proxies
upload bytes through the app (validated, ≤ `ATTACHMENT_MAX_BYTES`, default 4 MB) and
serves downloads via an RBAC-gated proxy route; presigned direct-to-storage upload —
which also lifts the per-file ceiling past the host's request-body limit — is a
documented scale seam (ADR-0017). No provider SDK ever leaks into feature code.

## Business Rules

- BR-1: Any project member (`MEMBER`/`LEAD`) can upload/delete their own
  attachments; `LEAD` can delete any attachment on the project (parity
  with Comments moderation).
- BR-2: Max file size per file, config-driven via `ATTACHMENT_MAX_BYTES`
  (default **4 MB**). While uploads pass *through* the app server the ceiling
  must stay under the host's request-body limit (many serverless platforms cap
  it at ~4.5 MB) — a larger value would look valid but be rejected at the
  platform edge. Raising the ceiling meaningfully (toward the 25 MB long-term
  target and beyond) is unlocked by **direct-to-storage upload** (ADR-0017 §4),
  where bytes bypass the app server entirely. The resolved limit is returned to
  the client (`AttachmentListDto.maxUploadBytes`) so the UI label + pre-check
  never drift from the server rule.
- BR-3: Allowed MIME types (allow-list, not block-list, per Security
  Architecture §4): common office/image/doc formats — `image/png`,
  `image/jpeg`, `image/gif`, `image/webp`, `application/pdf`,
  `application/msword`, `application/vnd.openxmlformats-officedocument.*`
  (Word/Excel/PowerPoint), `text/plain`, `text/csv`, `application/zip`.
- BR-4: Uploaded files are validated server-side for size and MIME type
  (BR-2, BR-3) regardless of client-side checks — the client check is a
  UX convenience only (Security Architecture §4).
- BR-5: Downloads are never served via a permanently public URL. The download
  and preview routes check access on every request and stream the bytes
  through `StorageAdapter.getObject`. No URL that works without a session is
  ever issued. If the ADR-0017 signed-URL seam is added for bandwidth, a signed
  URL lives at most 60 s, and previews stay on the proxy (BR-10).
- BR-6: Deleting an attachment removes both the DB row and the
  underlying storage object; if the storage delete fails, the DB row is
  still removed and the orphaned object is left for a periodic cleanup job
  (V2) rather than blocking the user-facing delete.
- BR-7 (files on comments, ADR-0062): an attachment may also point at one
  comment (`commentId`), set when that comment is posted (08_comments BR-10).
  It is still the issue's file: it is listed in the issue's Attachments,
  downloaded and deleted by the rules above. Deleting the comment clears the
  link, so the file is a plain issue file again. `AttachmentDto` carries
  `commentId`.
- BR-8 (preview, ADR-0089): only raster images (`image/png`, `image/jpeg`,
  `image/gif`, `image/webp`) and `application/pdf` are ever shown inline.
  SVG, HTML, XML, text, office files and anything else are download-only.
  This holds even if the BR-3 allow-list later grows. SVG and HTML can carry
  script and must never render on our origin.
- BR-9: the stored `mimeType` is the uploader's claim (BR-3 checks it against
  the list, not against the bytes). A file is served inline only when three
  things agree: the stored type is in the BR-8 list, the file extension
  belongs to that type (`png`; `jpg`/`jpeg`; `gif`; `webp`; `pdf`), and the
  bytes' magic number sniffs as that same type (PDF: `%PDF-` at byte 0). If
  they don't agree, the preview route sends `application/octet-stream` with
  `Content-Disposition: attachment`. `AttachmentDto.previewKind`/`previewUrl`
  are worked out from metadata alone, as an offer. The bytes are re-checked on
  every serve.
- BR-10: every file response (preview and download) sends
  `X-Content-Type-Options: nosniff`, a `Content-Security-Policy` with
  `default-src 'none'` and `sandbox`, `Cross-Origin-Resource-Policy:
  same-origin` and an RFC 5987-encoded file name. An inline preview may be
  framed by our own pages only (`frame-ancestors 'self'`,
  `X-Frame-Options: SAMEORIGIN`) and may sit in the viewer's private cache
  for 5 minutes. A download or refused preview may not be framed at all
  (`frame-ancestors 'none'`, `DENY`) and is never cached.
- BR-11: the preview runs the download's read check exactly: the caller's
  organization (F-1), the issue not deleted, the file not deleted. Any project
  reader (a VIEWER included) can preview what they can download. Another org,
  a deleted file or a deleted issue's file is a 404. Since 2026-12-26 the
  "issue not deleted" check applies to download as well.

## Database

`Attachment` — `docs/03_Database/01_Database_Design.md §2.11`.

## API

`GET/POST /issues/{issueId}/attachments`, `DELETE /attachments/{attachmentId}`,
`GET /attachments/{attachmentId}/download`, `GET /attachments/{attachmentId}/preview`
(BR-8–BR-11) — `docs/04_API/openapi.yaml`.

## UI

Attachments section within the Issue detail panel (screen #10):
drag-and-drop drop zone plus a traditional file picker, a list of existing
attachments with file-type icon, name, size, and uploader, download and
delete affordances.

- **Thumbnails:** a tile whose `previewKind` is `image` shows the original image
  from the preview route, scaled by CSS (`object-cover`, lazy). There is no
  thumbnail pipeline. If the image fails to load (e.g. the server refused to
  inline it, BR-9), the tile falls back to the file-type icon.
- **Viewer:** clicking a tile's name area opens a dialog over the issue's files
  (all of them, not just the four shown). The header shows the file name,
  size, uploader and "2 of 5", with Download and Close. Images render with
  `<img>`. PDFs render in `<object type="application/pdf">`, not a sandboxed
  `<iframe>`, because Chrome won't run its PDF viewer under the iframe
  sandbox attribute. The sandbox is the response's CSP (BR-10). Anything
  else, or an image or PDF the browser can't show, gets a "No preview" state
  with a Download button. ← / → and the Previous/Next buttons step through the
  files and wrap around. Esc and Close close it, and focus stays in the dialog
  while it's open. The viewer is loaded on first open, so it isn't part of the
  issue page's JavaScript.
- **Delete with Undo** (Design Principles §5, ADR-0089 §4): the tile disappears
  at once and a toast offers Undo. Delete removes the blob (BR-6), so the
  window is held in the browser: the `DELETE` is sent when the toast closes,
  or with `keepalive` if the tab closes first. Undo means it is never sent. If
  the server refuses the delete, the file comes back with an error toast.

## Acceptance Criteria

- Given a file over `ATTACHMENT_MAX_BYTES` (default 4 MB), when a user attempts
  to upload it, then the client rejects it instantly with a clear message and the
  server rejects it too with `422` (the security boundary).
- Given a `.exe` file, when a user attempts to upload it, then the API
  rejects it with `422` (not in the allow-list).
- Given an attachment, when a user clicks download, then the bytes are served
  through the RBAC-gated proxy route, never a permanent public link.
- Given a PNG, JPEG, GIF, WebP or PDF whose bytes match its type and name, when
  a reader clicks its tile, then it renders inline in the viewer. Its
  response carries `Content-Disposition: inline`, `nosniff` and a `sandbox`
  CSP.
- Given a file uploaded as `image/png` or `application/pdf` whose bytes are
  SVG or HTML, when anyone opens its preview, then the response is
  `application/octet-stream` with `attachment` disposition, and the viewer
  shows "No preview" with Download.
- Given a `.txt`, `.docx` or `.zip`, when its tile is clicked, then the viewer
  shows "No preview" with a Download button.
- Given the viewer is open on the first of three files, when the user presses
  →, then the second file is shown. Pressing → on the last shows the first,
  and Esc closes the viewer.
- Given a user in another organization, when they request a file's preview,
  then they get 404.
- Given a user deletes a file and clicks Undo in the toast, then the file is
  back in the list and is still there after a reload.

## Validation

Server-side: `mimeType` against the BR-3 allow-list, `sizeBytes <=
25_000_000`. At preview time, type, extension and magic bytes must agree
before anything is served inline (BR-9). Upload doesn't sniff yet (SEC-8). `fileName` sanitized (no path traversal characters) before
being used as the display name; the actual storage key is a generated
opaque identifier, never the raw file name (Security Architecture §4).

## Future Scope (all additive behind the same seam — ADR-0017)

- **Presigned direct-to-storage upload** (`getSignedUploadUrl`) for large files/scale.
- **Versioning** (`attachment_versions`); **deduplication** (content `sha256` + refcount);
  **virus scanning** (`scanStatus` + async worker, download gates on `CLEAN`);
  **derived thumbnails** (PERF-25; previews themselves shipped in ADR-0089);
  **server-side restore** for Undo (UX-26); **preview from comment file chips** (UX-27);
  **storage quotas** (per-org bytes sum);
  **expiring share links** (the signed-URL seam + a share record); **visibility**;
  **AI document processing** (extracted text/embeddings); **external storage integrations**
  (new `StorageAdapter` implementations); **drag-and-drop bulk uploads**.

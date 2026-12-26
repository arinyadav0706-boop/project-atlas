# ADR-0089: Attachment preview — proxied inline rendering of verified images and PDFs, and Undo held in the browser

**Status:** Accepted (2026-12-26; owner approval for UX-18 given 2026-12-26)
**Date:** 2026-12-26
**Deciders:** Founding CTO; Arin (go-ahead for UX-18)
**Amends:** ADR-0017 §4 (a second read route, same RBAC), §5 (Undo), §6 "Previews"
(built without derived thumbnails); 09_attachments (BR-8–BR-11, UI).
**Implements:** UX-18, interaction audit I-12.

## Context

A file tile only downloaded. Jira and Asana open a viewer: images and PDFs
inline, anything else with a Download button, image thumbnails on the tiles,
and Undo after a delete. Rendering a user's file *on our origin* is the
classic stored-XSS route, so the questions are which bytes may render, with
which headers, served from where.

Facts that shape the answer:

- Upload checks the browser-declared MIME against the allow-list (BR-3) and
  nothing else. The stored `mimeType` is a claim. A file uploaded as
  `image/png` can hold SVG with script; one uploaded as `application/pdf`
  can hold HTML.
- The allow-list has no SVG, HTML or XML today, but that's a policy. Nothing
  in the code enforces it at render time.
- Prod storage is Supabase. Its signed URLs serve the stored content type from
  Supabase's own domain with Supabase's headers. We can't add a CSP, `nosniff`
  or our own disposition there, and the same will be true of S3/GCS/Azure.
- The app sends `X-Frame-Options: DENY` everywhere (next.config).
- Delete removes the blob straight after soft-deleting the row (BR-6). The
  scheduler that could sweep blobs later isn't configured in prod (GL-10).
- There is no thumbnail pipeline. Adding one means an image-processing
  dependency (sharp) and derived objects.

## Decision

**1. A proxied preview route, not a signed URL.**
`GET /api/attachments/{id}/preview` runs the download's read check
(`AttachmentService.download`: org scope F-1, live issue, live file), reads
the bytes through `StorageAdapter.getObject` and streams them with our own
headers. No URL that works without a session is ever issued, so "short-lived
signed URL" has nothing to sign. If the ADR-0017 signed-URL seam is built
later for bandwidth, previews stay on the proxy, because the headers below are
the security, and a signed URL lasts at most 60 s.

**2. Inline only when three signals agree.** The stored type must be one of
`image/png`, `image/jpeg`, `image/gif`, `image/webp` or `application/pdf`.
The file extension must belong to that type. The bytes' magic number must
sniff as that same type (PDF: `%PDF-` at byte 0). Anything else is served as
`application/octet-stream` with `Content-Disposition: attachment`, whatever
it claims to be. That covers SVG, HTML, XML, text, office files and every
mismatch. The list's `previewKind`/`previewUrl` come from the metadata only,
as an offer. The bytes are re-checked on every serve, so a lying offer only
ever costs a "no preview" state (`attachment-preview.rules.ts`).

**3. Headers on every file response.**

| | Preview (inline) | Preview (refused) and Download |
|---|---|---|
| `Content-Type` | the verified type | `application/octet-stream` (download keeps the allow-listed stored type) |
| `Content-Disposition` | `inline; filename*=UTF-8''…` | `attachment; filename*=UTF-8''…` |
| `X-Content-Type-Options` | `nosniff` | `nosniff` |
| `Content-Security-Policy` | `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'; sandbox` | `default-src 'none'; frame-ancestors 'none'; sandbox` |
| `X-Frame-Options` | `SAMEORIGIN` (also a later next.config rule for this path) | `DENY` |
| `Cross-Origin-Resource-Policy` | `same-origin` | `same-origin` |
| `Cache-Control` | `private, max-age=300` | `private, no-store` |

The PDF is embedded with `<object type="application/pdf">`, not a sandboxed
`<iframe>`. Chrome refuses to run its PDF viewer under the iframe `sandbox`
attribute, but it does render under the CSP `sandbox` directive on the
response. Both were checked in Chrome on 2026-12-26. So the sandbox lives on
the response, and `<object>` gives a "no preview" fallback for browsers
without a viewer. `frame-ancestors 'self'` replaces the app-wide
`X-Frame-Options: DENY` for this one path in CSP-2 browsers.

**4. Undo is held in the browser.** Deleting hides the tile at once and shows
a toast with Undo. The `DELETE` is sent when the toast closes (auto-close or
dismiss), or after 30 s if the toast never showed. On `pagehide` anything
still waiting is sent with `keepalive`. Undo before then simply never sends
it. The timers live in a module, not the component, so leaving the issue
keeps the window. Every failure is fail-safe: the file stays, never
half-deleted. No restore endpoint, no schema change.

**5. Thumbnails are the original image, sized with CSS** (`object-cover` in
the 32/36 px tile box, `loading="lazy"`). No derived objects, no new
dependency.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Provider signed URL with `inline` disposition | Supabase/S3 serve their own headers: no CSP, no `nosniff` guarantee, and the stored (client-claimed) type goes out as is. A spoofed `image/png` holding SVG would render on the provider's domain, and the link works for anyone holding it until it expires. |
| Trust the stored `mimeType` for inline | It came from the uploader's browser. One forged request makes an HTML file "a PDF". |
| Reject mismatched bytes at upload | The right long-term fix (logged as SEC-8). It changes upload for every client, and existing rows still need the render-time check, so the check lives at render either way. |
| Sandboxed `<iframe>` for PDF | Chrome blocks its PDF viewer there (verified). Firefox renders, Chrome shows a blocked plugin. |
| Server-side restore endpoint (`POST /attachments/{id}/restore`) | Delete removes the blob (BR-6). Keeping it for an undo window needs a sweep that tracks purged rows (a schema change) on a scheduler that isn't configured in prod (GL-10). Without the sweep, every deleted file would stay in storage forever. Logged as UX-24. |
| A thumbnail pipeline (sharp, derived objects) | A native dependency and a write path for a 36 px square. The original image downloads once and is reused by the viewer (5-minute private cache). |

## Consequences

- **Positive:** files open in place with Jira-class behaviour. Nothing a user
  uploads can run script on our origin, whatever it claims to be. The route
  works the same on every storage provider. Download is hardened too
  (`nosniff`, sandbox CSP, `frame-ancestors 'none'`). An attachment on a
  deleted issue can no longer be downloaded or previewed.
- **Negative / trade-offs accepted:** preview bytes pass through the app
  server, like downloads (ADR-0017 §4). Large images are sent whole to the
  tile. Undo depends on the browser: a crash inside the 8 s window leaves the
  file in place (the safe direction), and another person sees the file for
  those seconds.
- **Follow-up actions:** SEC-8 (sniff at upload), UX-26 (server-side restore
  once a blob sweep exists), UX-27 (preview from a comment's file chip),
  PERF-25 (derived thumbnails if tile bytes ever matter).

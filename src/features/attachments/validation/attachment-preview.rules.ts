// What may render inside the browser, and with which headers (09_attachments
// BR-8…BR-11, ADR-0089). The stored mimeType came from the uploader's browser
// and upload checks it only against the allow-list (BR-3), so it is a claim,
// not a fact: a file is shown inline only when the claim, the file extension
// and the bytes' own signature all agree on a type in PREVIEWABLE. Everything
// else — SVG, HTML, XML, text, office files, any mismatch — is served as an
// opaque download.

export type PreviewKind = "image" | "pdf";

// Raster images and PDF only. SVG is absent on purpose: it is XML that can
// carry script, and an inline SVG on our origin is stored XSS.
const PREVIEWABLE: Record<string, { kind: PreviewKind; extensions: readonly string[] }> = {
  "image/png": { kind: "image", extensions: ["png"] },
  "image/jpeg": { kind: "image", extensions: ["jpg", "jpeg"] },
  "image/gif": { kind: "image", extensions: ["gif"] },
  "image/webp": { kind: "image", extensions: ["webp"] },
  "application/pdf": { kind: "pdf", extensions: ["pdf"] },
};

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot + 1).toLowerCase();
}

// From metadata alone — what the list offers to preview. The bytes are checked
// again when the preview is served (resolveServeMode), so a lie here only
// costs the viewer a "no preview" state, never an inline render.
export function previewKindOf(fileName: string, mimeType: string): PreviewKind | null {
  const entry = PREVIEWABLE[mimeType];
  if (!entry || !entry.extensions.includes(extensionOf(fileName))) return null;
  return entry.kind;
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Magic numbers of the five previewable types; anything else is null. PDF must
// start at byte 0: readers tolerate leading junk, but a file that starts with
// something else may be an HTML/PDF polyglot, and it costs nothing to refuse.
export function sniffPreviewMime(buffer: Buffer): string | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG)) return "image/png";
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (buffer.length >= 6) {
    const head = buffer.subarray(0, 6).toString("latin1");
    if (head === "GIF87a" || head === "GIF89a") return "image/gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("latin1") === "RIFF" &&
    buffer.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("latin1") === "%PDF-") {
    return "application/pdf";
  }
  return null;
}

export type ServeMode =
  | { inline: true; kind: PreviewKind; contentType: string }
  // The download route keeps the stored (allow-listed) type so the browser
  // suggests the right app; the preview route sends the untyped one.
  | { inline: false; contentType: string };

// The one decision the preview route makes. Inline needs all three to agree;
// otherwise the bytes go out as an untyped download, so a browser has nothing
// it could execute even if it ignored the disposition.
export function resolveServeMode(
  fileName: string,
  storedMimeType: string,
  buffer: Buffer,
): ServeMode {
  const kind = previewKindOf(fileName, storedMimeType);
  if (kind && sniffPreviewMime(buffer) === storedMimeType) {
    return { inline: true, kind, contentType: storedMimeType };
  }
  return { inline: false, contentType: "application/octet-stream" };
}

// RFC 6266 / 5987: the quoted form for old agents, filename* for the real name.
// encodeURIComponent leaves no quote, backslash or control byte to break out of
// the header.
export function contentDisposition(type: "inline" | "attachment", fileName: string): string {
  const encoded = encodeURIComponent(fileName);
  return `${type}; filename="${encoded}"; filename*=UTF-8''${encoded}`;
}

// Nothing in a served file may run, fetch or be framed by another site. The
// image/PDF policy keeps `sandbox` (Chrome still renders a PDF under it —
// checked 2026-12-26) and allows framing by our own pages only, which also
// overrides the app-wide X-Frame-Options: DENY in browsers that support CSP 2.
const INLINE_CSP =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'; sandbox";
const DOWNLOAD_CSP = "default-src 'none'; frame-ancestors 'none'; sandbox";

export function fileResponseHeaders(
  mode: ServeMode,
  fileName: string,
  byteLength: number,
): Record<string, string> {
  return {
    "Content-Type": mode.contentType,
    "Content-Length": String(byteLength),
    "Content-Disposition": contentDisposition(mode.inline ? "inline" : "attachment", fileName),
    "Content-Security-Policy": mode.inline ? INLINE_CSP : DOWNLOAD_CSP,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": mode.inline ? "SAMEORIGIN" : "DENY",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Referrer-Policy": "no-referrer",
    // Access is checked per request. A preview may sit in the viewer's own
    // cache for five minutes (the tile and the viewer load it twice, like an
    // avatar); a download is never cached.
    "Cache-Control": mode.inline ? "private, max-age=300" : "private, no-store",
  };
}

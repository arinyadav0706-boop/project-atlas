import { describe, expect, it } from "vitest";
import {
  contentDisposition,
  fileResponseHeaders,
  previewKindOf,
  resolveServeMode,
  sniffPreviewMime,
} from "./attachment-preview.rules";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const GIF = Buffer.from("GIF89a\x01\x00", "latin1");
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 ")]);
const PDF = Buffer.from("%PDF-1.7\n%âãÏÓ\n", "latin1");
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const HTML = Buffer.from("<!doctype html><script>alert(document.cookie)</script>");

describe("previewKindOf (metadata offer)", () => {
  it("offers raster images and PDF whose extension matches the type", () => {
    expect(previewKindOf("shot.PNG", "image/png")).toBe("image");
    expect(previewKindOf("photo.jpeg", "image/jpeg")).toBe("image");
    expect(previewKindOf("photo.jpg", "image/jpeg")).toBe("image");
    expect(previewKindOf("anim.gif", "image/gif")).toBe("image");
    expect(previewKindOf("pic.webp", "image/webp")).toBe("image");
    expect(previewKindOf("spec.pdf", "application/pdf")).toBe("pdf");
  });

  it("never offers SVG, HTML, XML, text or office files", () => {
    expect(previewKindOf("logo.svg", "image/svg+xml")).toBeNull();
    expect(previewKindOf("page.html", "text/html")).toBeNull();
    expect(previewKindOf("feed.xml", "application/xml")).toBeNull();
    expect(previewKindOf("notes.txt", "text/plain")).toBeNull();
    expect(previewKindOf("plan.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBeNull();
  });

  it("refuses a type the extension contradicts, or no extension", () => {
    expect(previewKindOf("evil.svg", "image/png")).toBeNull();
    expect(previewKindOf("evil.html", "application/pdf")).toBeNull();
    expect(previewKindOf("photo.png", "image/jpeg")).toBeNull();
    expect(previewKindOf("README", "image/png")).toBeNull();
  });
});

describe("sniffPreviewMime", () => {
  it("recognises the five signatures", () => {
    expect(sniffPreviewMime(PNG)).toBe("image/png");
    expect(sniffPreviewMime(JPEG)).toBe("image/jpeg");
    expect(sniffPreviewMime(GIF)).toBe("image/gif");
    expect(sniffPreviewMime(WEBP)).toBe("image/webp");
    expect(sniffPreviewMime(PDF)).toBe("application/pdf");
  });

  it("returns null for SVG, HTML, empty and short buffers", () => {
    expect(sniffPreviewMime(SVG)).toBeNull();
    expect(sniffPreviewMime(HTML)).toBeNull();
    expect(sniffPreviewMime(Buffer.alloc(0))).toBeNull();
    expect(sniffPreviewMime(Buffer.from([0x89, 0x50]))).toBeNull();
  });

  it("refuses a PDF signature that is not at byte 0 (polyglot guard)", () => {
    expect(sniffPreviewMime(Buffer.from("<html>%PDF-1.4"))).toBeNull();
  });
});

describe("resolveServeMode", () => {
  it("inlines only when type, extension and bytes agree", () => {
    expect(resolveServeMode("a.png", "image/png", PNG)).toEqual({
      inline: true,
      kind: "image",
      contentType: "image/png",
    });
    expect(resolveServeMode("a.pdf", "application/pdf", PDF)).toEqual({
      inline: true,
      kind: "pdf",
      contentType: "application/pdf",
    });
  });

  it("serves SVG and HTML as an untyped attachment, whatever they claim", () => {
    for (const [name, type, bytes] of [
      ["logo.svg", "image/svg+xml", SVG],
      ["page.html", "text/html", HTML],
      ["logo.png", "image/png", SVG], // spoofed type and extension, SVG bytes
      ["page.pdf", "application/pdf", HTML], // spoofed PDF, HTML bytes
      ["page.png", "image/png", HTML],
    ] as const) {
      expect(resolveServeMode(name, type, bytes)).toEqual({
        inline: false,
        contentType: "application/octet-stream",
      });
    }
  });

  it("refuses a real image whose bytes are another image type", () => {
    // Harmless bytes, but the stored type is wrong; never render a mismatch.
    expect(resolveServeMode("a.png", "image/png", JPEG).inline).toBe(false);
  });

  it("refuses a right signature under a wrong name", () => {
    expect(resolveServeMode("a.html", "image/png", PNG).inline).toBe(false);
  });
});

describe("headers", () => {
  it("encodes the file name so it cannot break out of the header", () => {
    const value = contentDisposition("attachment", 'a"; filename=evil.html\r\nX: 1.pdf');
    expect(value).not.toMatch(/[\r\n]/);
    expect(value.startsWith("attachment; filename=\"a%22%3B%20filename%3Devil.html")).toBe(true);
    expect(contentDisposition("inline", "résumé.pdf")).toBe(
      "inline; filename=\"r%C3%A9sum%C3%A9.pdf\"; filename*=UTF-8''r%C3%A9sum%C3%A9.pdf",
    );
  });

  it("an inline preview is sandboxed, nosniff, framable only by us", () => {
    const h = fileResponseHeaders({ inline: true, kind: "pdf", contentType: "application/pdf" }, "a.pdf", 10);
    expect(h["Content-Type"]).toBe("application/pdf");
    expect(h["Content-Disposition"]).toMatch(/^inline;/);
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Content-Security-Policy"]).toContain("default-src 'none'");
    expect(h["Content-Security-Policy"]).toContain("sandbox");
    expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'self'");
    expect(h["Content-Security-Policy"]).not.toContain("script-src");
    expect(h["X-Frame-Options"]).toBe("SAMEORIGIN");
  });

  it("anything else is an attachment that no page may frame", () => {
    const h = fileResponseHeaders({ inline: false, contentType: "application/octet-stream" }, "x.svg", 10);
    expect(h["Content-Disposition"]).toMatch(/^attachment;/);
    expect(h["Content-Type"]).toBe("application/octet-stream");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Content-Security-Policy"]).toBe("default-src 'none'; frame-ancestors 'none'; sandbox");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Cache-Control"]).toBe("private, no-store");
  });
});

import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

// Point the storage factory at a throwaway dir BEFORE any adapter is constructed
// (the factory caches on first use). Cheap, hermetic, and provider-agnostic —
// this is exactly what a self-hosted deploy runs (ADR-0017).
const STORAGE_DIR = path.join(os.tmpdir(), `eagles-att-${process.pid}`);
process.env.STORAGE_PROVIDER = "local";
process.env.STORAGE_LOCAL_DIR = STORAGE_DIR;

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { AttachmentService } from "@/features/attachments/services/attachment.service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses } from "./helpers/workflow";
import { GET as previewRoute } from "@/app/api/attachments/[attachmentId]/preview/route";
import { GET as downloadRoute } from "@/app/api/attachments/[attachmentId]/download/route";

// The route tests call the real handlers; only the session lookup is stubbed.
const session = vi.hoisted(() => ({ actor: null as Actor | null }));
vi.mock("@/features/authentication/services/actor.service", () => ({
  requireActor: async () => {
    if (!session.actor) throw new Error("no session");
    return session.actor;
  },
}));

// Integration — real Postgres + the on-disk LocalStorageAdapter. Proves the full
// attachment path (09_attachments.md, ADR-0017): upload writes a blob under an
// opaque key, list/download round-trip the bytes, RBAC on upload/delete, size +
// MIME rejection, and tenant isolation (F-1).

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({
    data: { name: `Org ${tag}`, domain: `${tag}.example.com` },
  });
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: `${tag}-lead@example.com`, name: `Lead ${tag}` },
  });
  const member = await prisma.user.create({
    data: { organizationId: org.id, email: `${tag}-mem@example.com`, name: `Member ${tag}` },
  });
  const viewer = await prisma.user.create({
    data: { organizationId: org.id, email: `${tag}-view@example.com`, name: `Viewer ${tag}` },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: tag.toUpperCase(), name: `Project ${tag}`, createdBy: lead.id },
  });
  await prisma.projectMember.createMany({
    data: [
      { projectId: project.id, userId: lead.id, role: "LEAD", createdBy: lead.id },
      { projectId: project.id, userId: member.id, role: "MEMBER", createdBy: lead.id },
      { projectId: project.id, userId: viewer.id, role: "VIEWER", createdBy: lead.id },
    ],
  });
  const asLead: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  const asMember: Actor = { userId: member.id, orgRole: "MEMBER", organizationId: org.id };
  const asViewer: Actor = { userId: viewer.id, orgRole: "MEMBER", organizationId: org.id };
  const issue = await IssueService.create(asLead, project.id, {
    type: "TASK",
    title: "Attach here",
    priority: "MEDIUM",
  });
  return { org, project, issue, asLead, asMember, asViewer };
}

const pdf = (bytes = "hello") => ({
  fileName: "report.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from(bytes),
});

beforeEach(reset);
afterAll(async () => {
  await prisma.$disconnect();
  await fs.rm(STORAGE_DIR, { recursive: true, force: true });
});

describe("Attachments integration", () => {
  it("uploads, lists, and downloads the exact bytes back", async () => {
    const { issue, asMember } = await seed("a1");
    const created = await AttachmentService.upload(asMember, issue.id, pdf("the-bytes"));
    expect(created.fileName).toBe("report.pdf");

    const listed = await AttachmentService.list(asMember, issue.id);
    expect(listed.items).toHaveLength(1);
    expect(listed.canUpload).toBe(true);

    const dl = await AttachmentService.download(asMember, created.id);
    expect(dl.body.toString()).toBe("the-bytes");
    expect(dl.mimeType).toBe("application/pdf");
  });

  it("stores the blob under an opaque key, not the filename", async () => {
    const { issue, asMember } = await seed("op");
    await AttachmentService.upload(asMember, issue.id, pdf());
    const row = await prisma.attachment.findFirstOrThrow({ select: { storageKey: true } });
    expect(row.storageKey.startsWith(`attachments/${issue.id}/`)).toBe(true);
    expect(row.storageKey).not.toContain("report.pdf");
  });

  it("rejects an oversize file and a disallowed MIME type", async () => {
    const { issue, asMember } = await seed("rej");
    await expect(
      AttachmentService.upload(asMember, issue.id, {
        fileName: "big.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.alloc(25_000_001),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      AttachmentService.upload(asMember, issue.id, {
        fileName: "evil.exe",
        mimeType: "application/x-msdownload",
        buffer: Buffer.from("x"),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("forbids a VIEWER from uploading", async () => {
    const { issue, asViewer } = await seed("vw");
    await expect(
      AttachmentService.upload(asViewer, issue.id, pdf()),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets a LEAD delete another member's file; a VIEWER cannot", async () => {
    const { issue, asMember, asLead, asViewer } = await seed("del");
    const created = await AttachmentService.upload(asMember, issue.id, pdf());

    await expect(AttachmentService.delete(asViewer, created.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await AttachmentService.delete(asLead, created.id);

    const listed = await AttachmentService.list(asMember, issue.id);
    expect(listed.items).toHaveLength(0);
    // The download of a soft-deleted attachment is gone.
    await expect(AttachmentService.download(asMember, created.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  describe("preview (BR-8–BR-11, ADR-0089)", () => {
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

    it("inlines a real PNG and PDF for any project reader, a VIEWER included", async () => {
      const { issue, asMember, asViewer } = await seed("pv");
      const img = await AttachmentService.upload(asMember, issue.id, {
        fileName: "shot.png",
        mimeType: "image/png",
        buffer: PNG,
      });
      const doc = await AttachmentService.upload(asMember, issue.id, pdf("%PDF-1.4 body"));
      expect(img.previewKind).toBe("image");
      expect(img.previewUrl).toBe(`/api/attachments/${img.id}/preview`);

      const a = await AttachmentService.preview(asViewer, img.id);
      expect(a.mode).toEqual({ inline: true, kind: "image", contentType: "image/png" });
      expect(a.body.equals(PNG)).toBe(true);
      const b = await AttachmentService.preview(asViewer, doc.id);
      expect(b.mode.inline).toBe(true);
    });

    it("never inlines bytes that contradict the stored type", async () => {
      const { issue, asMember } = await seed("ps");
      // Upload trusts the browser's type (BR-3); the preview must not.
      const fakePdf = await AttachmentService.upload(asMember, issue.id, {
        fileName: "invoice.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("<html><script>alert(document.cookie)</script></html>"),
      });
      const fakePng = await AttachmentService.upload(asMember, issue.id, {
        fileName: "logo.png",
        mimeType: "image/png",
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'),
      });
      const text = await AttachmentService.upload(asMember, issue.id, {
        fileName: "page.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("<html><script>alert(1)</script></html>"),
      });
      expect(text.previewUrl).toBeNull();
      for (const id of [fakePdf.id, fakePng.id, text.id]) {
        const out = await AttachmentService.preview(asMember, id);
        expect(out.mode).toEqual({ inline: false, contentType: "application/octet-stream" });
      }
    });

    it("refuses another org, a deleted file and a deleted issue's file", async () => {
      const a = await seed("p1");
      const b = await seed("p2");
      const created = await AttachmentService.upload(a.asMember, a.issue.id, {
        fileName: "shot.png",
        mimeType: "image/png",
        buffer: PNG,
      });
      await expect(AttachmentService.preview(b.asMember, created.id)).rejects.toBeInstanceOf(
        NotFoundError,
      );

      const other = await AttachmentService.upload(a.asMember, a.issue.id, pdf("%PDF-1.4"));
      await prisma.issue.update({ where: { id: a.issue.id }, data: { deletedAt: new Date() } });
      await expect(AttachmentService.preview(a.asMember, other.id)).rejects.toBeInstanceOf(
        NotFoundError,
      );
      await expect(AttachmentService.download(a.asMember, other.id)).rejects.toBeInstanceOf(
        NotFoundError,
      );

      await prisma.issue.update({ where: { id: a.issue.id }, data: { deletedAt: null } });
      await AttachmentService.delete(a.asMember, created.id);
      await expect(AttachmentService.preview(a.asMember, created.id)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  describe("preview and download responses", () => {
    const call = (route: typeof previewRoute, id: string) =>
      route(new Request(`http://test/api/attachments/${id}`) as never, {
        params: Promise.resolve({ attachmentId: id }),
      });

    it("a verified PDF goes out inline, sandboxed and nosniff", async () => {
      const { issue, asMember, asViewer } = await seed("rh");
      const doc = await AttachmentService.upload(asMember, issue.id, pdf("%PDF-1.4 x"));
      session.actor = asViewer;
      const res = await call(previewRoute, doc.id);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/pdf");
      expect(res.headers.get("content-disposition")).toMatch(/^inline; filename="report\.pdf"/);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("content-security-policy")).toContain("sandbox");
      expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
    });

    it("spoofed bytes go out as an untyped attachment; download is never inline", async () => {
      const { issue, asMember } = await seed("rx");
      const fake = await AttachmentService.upload(asMember, issue.id, {
        fileName: "invoice.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("<html><script>alert(1)</script></html>"),
      });
      session.actor = asMember;
      const res = await call(previewRoute, fake.id);
      expect(res.headers.get("content-type")).toBe("application/octet-stream");
      expect(res.headers.get("content-disposition")).toMatch(/^attachment;/);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");

      const dl = await call(downloadRoute, fake.id);
      expect(dl.headers.get("content-disposition")).toMatch(/^attachment;/);
      expect(dl.headers.get("x-content-type-options")).toBe("nosniff");
    });

    it("another org gets a 404, not the bytes", async () => {
      const a = await seed("ro");
      const b = await seed("rp");
      const doc = await AttachmentService.upload(a.asMember, a.issue.id, pdf("%PDF-1.4 x"));
      session.actor = b.asMember;
      const res = await call(previewRoute, doc.id);
      expect(res.status).toBe(404);
    });
  });

  it("isolates attachments across orgs (F-1)", async () => {
    const a = await seed("t1");
    const b = await seed("t2");
    const created = await AttachmentService.upload(a.asMember, a.issue.id, pdf());
    // b's member has no visibility into a's project — treated as absent.
    await expect(AttachmentService.download(b.asMember, created.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

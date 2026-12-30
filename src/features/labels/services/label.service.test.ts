import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/labels/repositories/label.repository", () => ({
  LabelRepository: {
    count: vi.fn(),
    listPage: vi.fn(),
    findManyByIds: vi.fn(),
    findById: vi.fn(),
    findByNameCI: vi.fn(),
    listByIds: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    listForIssue: vi.fn(),
    setForIssue: vi.fn(),
  },
}));
vi.mock("@/features/issues/repositories/issue.repository", () => ({
  IssueRepository: { findProjectId: vi.fn() },
}));
vi.mock("@/features/projects/services/project.service", () => ({
  ProjectService: { getContext: vi.fn(), getMemberRole: vi.fn(), isLeadAnywhere: vi.fn() },
}));
vi.mock("@/features/admin/services/audit-log.service", () => ({
  AuditLogService: { record: vi.fn() },
}));

import { LabelRepository } from "@/features/labels/repositories/label.repository";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import { LabelService } from "./label.service";
import { ConflictError, ForbiddenError, NotFoundError } from "@/shared/lib/errors";

const repo = vi.mocked(LabelRepository);
const issues = vi.mocked(IssueRepository);
const projects = vi.mocked(ProjectService);

const actor: Actor = { userId: "u-1", orgRole: "MEMBER", organizationId: "org-1" };

beforeEach(() => {
  vi.resetAllMocks();
  projects.isLeadAnywhere.mockResolvedValue(false);
});

describe("LabelService.create", () => {
  it("rejects a case-insensitive duplicate", async () => {
    repo.findByNameCI.mockResolvedValue({
      id: "l-9",
      name: "Bug",
      color: "#000000",
      organizationId: "org-1",
    } as never);
    await expect(
      LabelService.create(actor, { name: "bug", color: "#111111" }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("creates when the name is free", async () => {
    repo.findByNameCI.mockResolvedValue(null);
    repo.create.mockResolvedValue({ id: "l-1", name: "bug", color: "#111111" } as never);
    await expect(LabelService.create(actor, { name: "bug", color: "#111111" })).resolves.toMatchObject(
      { id: "l-1" },
    );
  });
});

describe("LabelService manage-gate (BR-2)", () => {
  it("forbids a non-lead member from updating", async () => {
    repo.findById.mockResolvedValue({
      id: "l-1",
      name: "bug",
      color: "#000",
      organizationId: "org-1",
    } as never);
    projects.isLeadAnywhere.mockResolvedValue(false); // not a lead anywhere
    await expect(
      LabelService.update(actor, "l-1", { name: "defect" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("allows an org ADMIN to update", async () => {
    const admin: Actor = { ...actor, orgRole: "ADMIN" };
    repo.findById.mockResolvedValue({
      id: "l-1",
      name: "bug",
      color: "#000",
      organizationId: "org-1",
    } as never);
    repo.findByNameCI.mockResolvedValue(null);
    repo.update.mockResolvedValue({ id: "l-1", name: "defect", color: "#000" } as never);
    await expect(LabelService.update(admin, "l-1", { name: "defect" })).resolves.toMatchObject({
      name: "defect",
    });
  });
});

describe("LabelService.setForIssue", () => {
  beforeEach(() => {
    issues.findProjectId.mockResolvedValue({ id: "i-1", projectId: "p-1" } as never);
    projects.getContext.mockResolvedValue({
      id: "p-1",
      organizationId: "org-1",
      key: "P",
      name: "P",
      status: "ACTIVE",
    } as never);
    projects.getMemberRole.mockResolvedValue("MEMBER");
  });

  it("rejects ids that aren't live org labels", async () => {
    repo.listByIds.mockResolvedValue([{ id: "l-1" }] as never); // only 1 of 2 found
    await expect(
      LabelService.setForIssue(actor, "i-1", ["l-1", "l-ghost"]),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.setForIssue).not.toHaveBeenCalled();
  });

  it("forbids a VIEWER from applying labels", async () => {
    projects.getMemberRole.mockResolvedValue("VIEWER");
    await expect(LabelService.setForIssue(actor, "i-1", [])).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe("LabelService.page (17_labels BR-9, FILT-29)", () => {
  const label = (id: string, name: string) => ({ id, name, color: "#2563EB" });

  it("asks for one more than it shows and says the page was cut", async () => {
    repo.listPage.mockResolvedValue([label("a", "a"), label("b", "b"), label("c", "c")] as never);
    const page = await LabelService.page(actor, { take: 2 });
    expect(repo.listPage).toHaveBeenCalledWith("org-1", { q: undefined, take: 3 });
    expect(page.items.map((l) => l.id)).toEqual(["a", "b"]);
    expect(page.hasMore).toBe(true);
    expect(repo.findByNameCI).not.toHaveBeenCalled();
    expect(repo.findManyByIds).not.toHaveBeenCalled();
  });

  it("names the chosen ids after the page, once", async () => {
    repo.listPage.mockResolvedValue([label("a", "a")] as never);
    repo.findManyByIds.mockResolvedValue([label("a", "a"), label("z", "zeta")] as never);
    const page = await LabelService.page(actor, { ids: ["a", "z"] });
    expect(repo.findManyByIds).toHaveBeenCalledWith("org-1", ["a", "z"]);
    expect(page.items.map((l) => l.id)).toEqual(["a", "z"]);
    expect(page.hasMore).toBe(false);
  });

  it("lists the exact match for the words even past the cut (BR-3)", async () => {
    repo.listPage.mockResolvedValue([label("a", "a-bug"), label("b", "b-bug")] as never);
    repo.findByNameCI.mockResolvedValue({ ...label("x", "Bug"), organizationId: "org-1" } as never);
    const page = await LabelService.page(actor, { q: "bug", take: 1 });
    expect(repo.listPage).toHaveBeenCalledWith("org-1", { q: "bug", take: 2 });
    expect(repo.findByNameCI).toHaveBeenCalledWith("org-1", "bug");
    expect(page.items).toEqual([label("a", "a-bug"), label("x", "Bug")]);
    expect(page.hasMore).toBe(true);
  });

  it("keeps the rights the full list reports (BR-1, BR-2)", async () => {
    repo.listPage.mockResolvedValue([] as never);
    projects.isLeadAnywhere.mockResolvedValue(true);
    expect(await LabelService.page(actor)).toEqual({ items: [], hasMore: false, canCreate: true, canManage: true });
  });
});

describe("LabelService.table and named (17_labels BR-9, BR-10, FILT-32)", () => {
  const label = (id: string, name: string) => ({ id, name, color: "#2563EB" });

  it("reads the page the count allows, the last when asked past it", async () => {
    repo.count.mockResolvedValue(23);
    repo.listPage.mockResolvedValue([label("w", "w")] as never);
    const table = await LabelService.table(actor, { q: "w", page: 7, pageSize: 10 });
    expect(repo.count).toHaveBeenCalledWith("org-1", "w");
    expect(repo.listPage).toHaveBeenCalledWith("org-1", { q: "w", skip: 20, take: 10 });
    expect(table).toEqual({
      items: [label("w", "w")],
      total: 23,
      page: 3,
      pageSize: 10,
      q: "w",
      canCreate: true,
      canManage: false,
    });
  });

  it("reads the first page of ten with no words, even with no labels at all", async () => {
    repo.count.mockResolvedValue(0);
    repo.listPage.mockResolvedValue([] as never);
    const table = await LabelService.table(actor);
    expect(repo.listPage).toHaveBeenCalledWith("org-1", { q: undefined, skip: 0, take: 10 });
    expect(table).toMatchObject({ page: 1, total: 0, q: "" });
  });

  it("names labels by id once each, and reads nothing for none", async () => {
    repo.findManyByIds.mockResolvedValue([label("a", "a")] as never);
    expect(await LabelService.named(actor, ["a", "a", "b"])).toEqual([label("a", "a")]);
    expect(repo.findManyByIds).toHaveBeenCalledWith("org-1", ["a", "b"]);
    repo.findManyByIds.mockClear();
    expect(await LabelService.named(actor, [])).toEqual([]);
    expect(repo.findManyByIds).not.toHaveBeenCalled();
  });
});

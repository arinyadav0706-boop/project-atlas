import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";
import { ConflictError, ForbiddenError, NotFoundError } from "@/shared/lib/errors";

vi.mock("@/features/issues/repositories/issue.repository", () => ({
  IssueRepository: { findDetail: vi.fn() },
}));
vi.mock("@/features/issues/services/issue.service", () => ({
  IssueService: { delete: vi.fn() },
}));

import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { IssueService } from "@/features/issues/services/issue.service";
import { BulkDeleteService } from "./bulk-delete.service";
import { bulkDeleteSchema } from "@/features/bulk-edit/validation/bulk-edit.schemas";

const repo = vi.mocked(IssueRepository);
const issues = vi.mocked(IssueService);
const actor: Actor = { userId: "u1", organizationId: "org-1", orgRole: "MEMBER" } as Actor;

const rows: Record<string, { key: string; parentId: string | null }> = {
  a: { key: "PL-1", parentId: null },
  b: { key: "PL-2", parentId: null },
  parent: { key: "PL-3", parentId: null },
  sub: { key: "PL-4", parentId: "parent" },
};

beforeEach(() => {
  vi.resetAllMocks();
  repo.findDetail.mockImplementation((async (id: string) =>
    rows[id] ? { id, ...rows[id] } : null) as never);
});

describe("BulkDeleteService (23_bulk_edit BR-15)", () => {
  it("deletes what the single delete allows and reports the rest per issue", async () => {
    issues.delete.mockImplementation(async (_actor, id) => {
      if (id === "b") throw new ForbiddenError("no");
    });

    const result = await BulkDeleteService.apply(actor, { issueIds: ["a", "b"] });

    expect(result).toMatchObject({ deleted: 1, failed: 1 });
    expect(result.results).toEqual([
      { issueId: "a", key: "PL-1", outcome: "deleted" },
      expect.objectContaining({ issueId: "b", key: "PL-2", outcome: "failed", reason: "forbidden" }),
    ]);
  });

  it("reports a subtask that went with its selected parent as deleted", async () => {
    const gone = new Set<string>();
    issues.delete.mockImplementation(async (_actor, id) => {
      if (gone.has(id)) throw new NotFoundError("gone");
      gone.add(id);
      if (id === "parent") gone.add("sub");
    });

    const result = await BulkDeleteService.apply(actor, { issueIds: ["parent", "sub"] });

    expect(result).toMatchObject({ deleted: 2, failed: 0 });
    expect(result.results[1]).toEqual({ issueId: "sub", key: "PL-4", outcome: "deleted" });
  });

  it("maps an archived project to `archived` and withholds the key of an unknown id", async () => {
    issues.delete.mockImplementation(async (_actor, id) => {
      if (id === "a") throw new ConflictError("archived");
      throw new NotFoundError("nope");
    });

    const result = await BulkDeleteService.apply(actor, { issueIds: ["a", "elsewhere"] });

    expect(result.results).toEqual([
      expect.objectContaining({ issueId: "a", outcome: "failed", reason: "archived" }),
      expect.objectContaining({ issueId: "elsewhere", key: null, reason: "not_found" }),
    ]);
  });

  it("does not swallow an unexpected error", async () => {
    issues.delete.mockRejectedValue(new Error("db down"));
    await expect(BulkDeleteService.apply(actor, { issueIds: ["a"] })).rejects.toThrow("db down");
  });

  it("the schema caps the selection at 100 and removes repeats", () => {
    expect(bulkDeleteSchema.safeParse({ issueIds: [] }).success).toBe(false);
    expect(
      bulkDeleteSchema.safeParse({ issueIds: Array.from({ length: 101 }, (_, i) => `i${i}`) })
        .success,
    ).toBe(false);
    expect(bulkDeleteSchema.parse({ issueIds: ["a", "a", "b"] }).issueIds).toEqual(["a", "b"]);
  });
});

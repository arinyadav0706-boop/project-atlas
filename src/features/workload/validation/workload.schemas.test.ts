import { describe, expect, it } from "vitest";
import {
  workloadCellQuerySchema,
  workloadColumnQuerySchema,
  workloadQueryFromSearchParams,
  workloadQuerySchema,
  workloadUserParamsSchema,
  workloadUserQuerySchema,
} from "./workload.schemas";

// Regression: these schemas originally used `.cuid()`, which rejected every id
// EAGLES did not mint itself — seeded demo data and anything imported during a
// client migration — so the team picker and the drill-in both 400'd in
// production. Ids are opaque here; the org-scoped lookup is the real guard.

describe("id validation accepts any opaque id", () => {
  it("accepts a cuid", () => {
    const id = "clzq1p2xk0000abcd1234efgh";
    expect(workloadQuerySchema.parse({ teamId: id }).teamId).toBe(id);
    expect(workloadUserParamsSchema.parse({ userId: id }).userId).toBe(id);
  });

  it("accepts a seeded id that is not a cuid", () => {
    expect(workloadQuerySchema.parse({ teamId: "verus-team-eng" }).teamId).toBe("verus-team-eng");
    expect(workloadUserParamsSchema.parse({ userId: "verus-u-000" }).userId).toBe("verus-u-000");
  });

  it("accepts a uuid, as an imported dataset might carry", () => {
    const id = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";
    expect(workloadUserParamsSchema.parse({ userId: id }).userId).toBe(id);
  });

  it("treats teamId as optional (no team selected yet)", () => {
    expect(workloadQuerySchema.parse({}).teamId).toBeUndefined();
    expect(workloadQuerySchema.parse({ teamId: undefined }).teamId).toBeUndefined();
  });
});

describe("id validation still rejects junk", () => {
  it("rejects an empty id", () => {
    expect(() => workloadUserParamsSchema.parse({ userId: "" })).toThrow();
    expect(() => workloadQuerySchema.parse({ teamId: "" })).toThrow();
  });

  it("rejects an absurdly long id rather than passing it to the database", () => {
    expect(() => workloadUserParamsSchema.parse({ userId: "x".repeat(65) })).toThrow();
  });

  it("rejects a missing userId", () => {
    expect(() => workloadUserParamsSchema.parse({})).toThrow();
  });
});

describe("scope and filter (21_workload §7)", () => {
  it("accepts a project scope and the Active sprints filter", () => {
    expect(workloadQuerySchema.parse({ projectId: "p1", sprint: "active" })).toEqual({
      projectId: "p1",
      sprint: "active",
    });
  });

  it("refuses a team and a project at once", () => {
    expect(() => workloadQuerySchema.parse({ teamId: "t1", projectId: "p1" })).toThrow();
  });

  it("refuses any sprint value but 'active'", () => {
    expect(() => workloadQuerySchema.parse({ sprint: "planned" })).toThrow();
    expect(() => workloadUserQuerySchema.parse({ sprint: "true" })).toThrow();
  });

  it("reads a page link leniently: junk drops out, the team wins a tie", () => {
    expect(workloadQueryFromSearchParams({ teamId: "t1", projectId: "p1", sprint: "yes" })).toEqual({
      teamId: "t1",
    });
    expect(workloadQueryFromSearchParams({ teamId: "", projectId: "p1", sprint: "active" })).toEqual({
      projectId: "p1",
      sprint: "active",
    });
    expect(workloadQueryFromSearchParams({ teamId: "x".repeat(65) })).toEqual({});
  });
});

describe("a grid cell's query (21_workload BR-22)", () => {
  it("takes a Monday's date or a named column, with the page's narrowing", () => {
    expect(workloadCellQuerySchema.parse({ week: "2026-12-28", teamId: "t1", sprint: "active" })).toEqual({
      week: "2026-12-28",
      teamId: "t1",
      sprint: "active",
    });
    for (const week of ["overdue", "later", "unscheduled", "total"]) {
      expect(workloadCellQuerySchema.safeParse({ week }).success).toBe(true);
    }
  });

  it("refuses a missing or malformed week, and a team with a project", () => {
    expect(workloadCellQuerySchema.safeParse({}).success).toBe(false);
    expect(workloadCellQuerySchema.safeParse({ week: "next" }).success).toBe(false);
    expect(workloadCellQuerySchema.safeParse({ week: "2026-12-28T00:00:00.000Z" }).success).toBe(false);
    expect(workloadCellQuerySchema.safeParse({ week: "2026-13-01" }).success).toBe(false);
    expect(workloadCellQuerySchema.safeParse({ week: "later", teamId: "t1", projectId: "p1" }).success).toBe(false);
  });
});

describe("paging and the Total row's query (21_workload BR-22, BR-23)", () => {
  it("takes an opaque cursor, bounded", () => {
    expect(workloadCellQuerySchema.parse({ week: "total", cursor: "abc" })).toEqual({ week: "total", cursor: "abc" });
    expect(workloadCellQuerySchema.safeParse({ week: "total", cursor: "" }).success).toBe(false);
    expect(workloadCellQuerySchema.safeParse({ week: "total", cursor: "x".repeat(201) }).success).toBe(false);
  });

  it("needs exactly one of a team and a project for a Total-row list", () => {
    expect(workloadColumnQuerySchema.parse({ week: "2026-12-28", teamId: "t1" })).toEqual({
      week: "2026-12-28",
      teamId: "t1",
    });
    expect(workloadColumnQuerySchema.safeParse({ week: "total", projectId: "p1", sprint: "active" }).success).toBe(true);
    expect(workloadColumnQuerySchema.safeParse({ week: "total" }).success).toBe(false);
    expect(workloadColumnQuerySchema.safeParse({ week: "total", teamId: "t1", projectId: "p1" }).success).toBe(false);
    expect(workloadColumnQuerySchema.safeParse({ week: "soon", teamId: "t1" }).success).toBe(false);
  });
});

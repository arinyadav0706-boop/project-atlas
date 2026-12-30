import { describe, expect, it } from "vitest";
import {
  issueFilterWhere,
  issueOrderBy,
  reverseOrderBy,
} from "@/features/issues/repositories/issue-filter.repository";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";

const scope = { projectIds: ["p1", "p2"] };

describe("project scope", () => {
  it("always constrains to the scope it was given", () => {
    expect(issueFilterWhere(scope, {}).projectId).toEqual({ in: ["p1", "p2"] });
  });

  it("ignores projectIds on the filter — scope is the service's job (ADR-0040 §1)", () => {
    // A saved view naming p9 must not reach outside the resolved scope; the
    // intersection happens before this function is called.
    const where = issueFilterWhere(scope, { projectIds: ["p9"] });
    expect(where.projectId).toEqual({ in: ["p1", "p2"] });
  });

  it("excludes soft-deleted issues", () => {
    expect(issueFilterWhere(scope, {}).deletedAt).toBeNull();
  });
});

describe("status and openOnly", () => {
  it("maps openOnly to everything except DONE", () => {
    expect(issueFilterWhere(scope, { openOnly: true }).status).toEqual({ not: "DONE" });
  });

  it("lets an explicit status win over openOnly", () => {
    const where = issueFilterWhere(scope, { openOnly: true, status: "IN_REVIEW" });
    expect(where.status).toBe("IN_REVIEW");
  });

  it("constrains nothing when neither is set", () => {
    expect(issueFilterWhere(scope, {}).status).toBeUndefined();
  });
});

// The tri-state is the reason this is not a truthiness check: `false` is a
// constraint ("unestimated"), not an absent filter.
describe("hasEstimate", () => {
  it("false means no estimate recorded", () => {
    expect(issueFilterWhere(scope, { hasEstimate: false }).estimateMinutes).toBeNull();
  });

  it("true means any estimate", () => {
    expect(issueFilterWhere(scope, { hasEstimate: true }).estimateMinutes).toEqual({
      not: null,
    });
  });

  it("absent leaves estimates alone", () => {
    expect(issueFilterWhere(scope, {}).estimateMinutes).toBeUndefined();
  });
});

// A Wednesday, as the service resolves it (ADR-0095). The week runs Monday 14
// to Sunday 20 December 2026.
const TODAY = "2026-12-16";
const where = (filter: IssueFilter) => issueFilterWhere(scope, { today: TODAY, ...filter }).AND;

describe("due dates (22_saved_views BR-13)", () => {
  it("counts days, so work due today is not overdue", () => {
    expect(where({ due: "OVERDUE" })).toEqual([
      { dueDate: { lt: new Date("2026-12-16T00:00:00.000Z") }, status: { not: "DONE" } },
    ]);
  });

  it("reads Monday to Sunday from the clock; older open work is Overdue, not this week", () => {
    expect(where({ due: "THIS_WEEK" })).toEqual([
      { dueDate: { gte: new Date("2026-12-14T00:00:00.000Z"), lt: new Date("2026-12-21T00:00:00.000Z") } },
    ]);
  });

  it("reads today as one whole day, in every status (04_issues BR-19)", () => {
    expect(where({ due: "TODAY" })).toEqual([
      { dueDate: { gte: new Date("2026-12-16T00:00:00.000Z"), lt: new Date("2026-12-17T00:00:00.000Z") } },
    ]);
    // A due date is a day, not an instant: the service's org day decides.
    expect(issueFilterWhere(scope, { due: "TODAY", today: "2026-12-17" }).AND).toEqual([
      { dueDate: { gte: new Date("2026-12-17T00:00:00.000Z"), lt: new Date("2026-12-18T00:00:00.000Z") } },
    ]);
  });

  it("includes both ends of an exact range, and either end alone", () => {
    expect(where({ dueFrom: "2026-12-01", dueTo: "2026-12-05" })).toEqual([
      {
        dueDate: {
          gte: new Date("2026-12-01T00:00:00.000Z"),
          lt: new Date("2026-12-06T00:00:00.000Z"),
        },
      },
    ]);
    expect(where({ dueTo: "2026-12-05" })).toEqual([
      { dueDate: { lt: new Date("2026-12-06T00:00:00.000Z") } },
    ]);
  });

  it("finds issues with no due date, and lets the word beat the days", () => {
    expect(where({ due: "NONE", dueFrom: "2026-12-01" })).toEqual([{ dueDate: null }]);
  });

  it("does not overwrite the status filter", () => {
    const both = issueFilterWhere(scope, { due: "OVERDUE", status: "IN_REVIEW", today: TODAY });
    expect(both.status).toBe("IN_REVIEW");
    expect(both.AND).toHaveLength(1);
  });
});

// ADR-0095: the service passes the organization's today. Monday 28 Dec 00:30
// IST is still Sunday 27 Dec in UTC; the week is the IST one.
describe("due dates on the organization's clock", () => {
  it("starts this week on the org's Monday while UTC is still on Sunday", () => {
    expect(where({ due: "THIS_WEEK", today: "2026-12-28" })).toEqual([
      { dueDate: { gte: new Date("2026-12-28T00:00:00.000Z"), lt: new Date("2027-01-04T00:00:00.000Z") } },
    ]);
  });

  it("calls work due on the org's yesterday overdue, and the org's today not", () => {
    expect(where({ due: "OVERDUE", today: "2026-12-29" })).toEqual([
      { dueDate: { lt: new Date("2026-12-29T00:00:00.000Z") }, status: { not: "DONE" } },
    ]);
  });

  it("ignores a today the request tried to send: the schema has no such key", async () => {
    const { issueFilterSchema } = await import("@/features/issues/validation/issue-filter.schemas");
    expect(issueFilterSchema.parse({ due: "OVERDUE", today: "2099-01-01" })).not.toHaveProperty("today");
  });
});

describe("start dates (04_issues BR-20)", () => {
  it("includes both ends, so from and to the same day is that day", () => {
    expect(where({ startFrom: "2026-12-16", startTo: "2026-12-16" })).toEqual([
      { startDate: { gte: new Date("2026-12-16T00:00:00.000Z"), lt: new Date("2026-12-17T00:00:00.000Z") } },
    ]);
  });

  it("takes either end alone, and leaves the due constraint its own clause", () => {
    expect(where({ startFrom: "2026-12-01" })).toEqual([{ startDate: { gte: new Date("2026-12-01T00:00:00.000Z") } }]);
    expect(where({ startTo: "2026-12-05", due: "OVERDUE" })).toEqual([
      { dueDate: { lt: new Date("2026-12-16T00:00:00.000Z") }, status: { not: "DONE" } },
      { startDate: { lt: new Date("2026-12-06T00:00:00.000Z") } },
    ]);
  });

  it("constrains nothing when neither end is set", () => {
    expect(where({})).toBeUndefined();
  });
});

describe("completed between days (04_issues BR-18)", () => {
  it("includes both ends on resolvedAt, and either end alone still means resolved", () => {
    expect(where({ completedFrom: "2026-12-21", completedTo: "2026-12-27" })).toEqual([
      {
        resolvedAt: {
          not: null,
          gte: new Date("2026-12-21T00:00:00.000Z"),
          lt: new Date("2026-12-28T00:00:00.000Z"),
        },
      },
    ]);
    expect(where({ completedTo: "2026-12-27" })).toEqual([
      { resolvedAt: { not: null, lt: new Date("2026-12-28T00:00:00.000Z") } },
    ]);
  });

  it("sits beside a due range rather than replacing it", () => {
    expect(where({ dueTo: "2026-12-31", completedFrom: "2026-12-21" })).toHaveLength(2);
  });
});

describe("people and parents (BR-14)", () => {
  it("finds unassigned work, unless a person is named", () => {
    expect(issueFilterWhere(scope, { unassigned: true }).assigneeId).toBeNull();
    expect(issueFilterWhere(scope, { unassigned: true, assigneeId: "u1" }).assigneeId).toBe("u1");
    expect(issueFilterWhere(scope, {})).not.toHaveProperty("assigneeId");
  });

  it("narrows to one issue's subtasks", () => {
    expect(issueFilterWhere(scope, { parentId: "i1" }).parentId).toBe("i1");
  });
});

describe("search by key (BR-15)", () => {
  const title = (contains: string) => ({ title: { contains, mode: "insensitive" } });

  it("matches a key in any letter case", () => {
    expect(where({ search: "vwp-42" })).toEqual([
      { OR: [title("vwp-42"), { key: { startsWith: "VWP-42" } }] },
    ]);
  });

  it("treats a plain number as an issue number", () => {
    expect(where({ search: "42" })).toEqual([{ OR: [title("42"), { key: { endsWith: "-42" } }] }]);
  });

  it("searches only titles for ordinary words", () => {
    for (const search of ["log", "e-mail", "sign-in 2", "VWP-"]) {
      expect(where({ search }), search).toEqual([title(search)]);
    }
  });
});

// RP-22: Delivery's "No team" row as a list.
describe("noTeam", () => {
  const noTeamClause = {
    assigneeId: { not: null },
    NOT: { assignee: { isActive: true, deletedAt: null, teamMemberships: { some: { team: { deletedAt: null } } } } },
  };

  it("is assigned and not an active account in a live team, as Delivery joins it", () => {
    expect(issueFilterWhere(scope, { noTeam: true }).AND).toEqual([noTeamClause]);
  });

  it("sits beside a named assignee rather than replacing it", () => {
    const where = issueFilterWhere(scope, { noTeam: true, assigneeId: "u1" });
    expect(where.assigneeId).toBe("u1");
    expect(where.AND).toEqual([noTeamClause]);
  });

  it("gives way to a named team", () => {
    const where = issueFilterWhere(scope, { noTeam: true, teamId: "t1" });
    expect(where.AND).toBeUndefined();
    expect(where.assignee).toMatchObject({ teamMemberships: { some: { teamId: "t1" } } });
  });
});

describe("Recently resolved (04_issues BR-17a)", () => {
  it("puts the latest finish first, open issues last, and breaks ties by id", () => {
    expect(issueOrderBy("RESOLVED_DESC")).toEqual([
      { resolvedAt: { sort: "desc", nulls: "last" } },
      { id: "asc" },
    ]);
  });

  it("walks backwards with the open issues first, so the arrows read it from the end", () => {
    expect(reverseOrderBy(issueOrderBy("RESOLVED_DESC"))).toEqual([
      { resolvedAt: { sort: "asc", nulls: "first" } },
      { id: "desc" },
    ]);
  });
});

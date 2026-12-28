import { describe, expect, it } from "vitest";
import { issueFilterSchema, parseIssueFilter, parseIssueFilterLeniently } from "./issue-filter.schemas";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { isIssueFilterActive, issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";

// The shared filter parser (ADR-0008). Every list route reads its constraints
// through this, and two of them decide a default from how many keys come back.

describe("an empty query is an EMPTY filter", () => {
  // The regression. Zod keeps a key whose value parsed to `undefined`, so this
  // used to return fifteen keys — semantically empty, but
  // `Object.keys(filter).length` said fifteen. The Timeline and the Calendar
  // both default to open work by asking exactly that question, so the default
  // never fired and both opened on the archive instead. Nothing tested it,
  // because the parser was "obviously" fine.
  it("has no keys at all", () => {
    expect(parseIssueFilter(new URLSearchParams())).toEqual({});
    expect(Object.keys(parseIssueFilter(new URLSearchParams()))).toHaveLength(0);
  });

  it("still has no keys when the query is present but says nothing", () => {
    // A blank `search=` means "no filter", not "match the empty string".
    const q = new URLSearchParams("search=&hasEstimate=maybe&subtask=yes");
    expect(parseIssueFilter(q)).toEqual({});
  });
});

describe("what it does keep", () => {
  it("keeps only the constraints that were actually set", () => {
    const q = new URLSearchParams("openOnly=true&priority=HIGH");
    expect(parseIssueFilter(q)).toEqual({ openOnly: true, priority: "HIGH" });
  });

  it("keeps a FALSE that is a real constraint", () => {
    // `hasEstimate=false` means "unestimated" — dropping it because it is
    // falsy would silently widen the filter.
    expect(parseIssueFilter(new URLSearchParams("hasEstimate=false"))).toEqual({
      hasEstimate: false,
    });
    expect(parseIssueFilter(new URLSearchParams("blocked=false"))).toEqual({
      blocked: false,
    });
  });

  it("round-trips through the query builder", () => {
    const filter = { openOnly: true, priority: "HIGH", search: "billing" } as const;
    expect(parseIssueFilter(issueFilterToQuery(filter))).toEqual(filter);
  });

  it.each<IssueFilter>([
    { due: "THIS_WEEK" },
    { due: "TODAY" },
    { dueFrom: "2026-12-01", dueTo: "2026-12-31" },
    { startFrom: "2026-12-16", startTo: "2026-12-16" },
    { startTo: "2026-12-31" },
    { completedFrom: "2026-12-21", completedTo: "2026-12-27", assigneeId: "u1" },
    { unassigned: true },
    { noEpic: true },
    { noTeam: true, openOnly: true, scope: "all" },
    { parentId: "i1", search: "VWP-42" },
    { hasEstimate: false },
    { projectIds: ["p1"] },
  ])("round-trips %j, and counts it as a filter", (filter) => {
    expect(parseIssueFilter(issueFilterToQuery(filter))).toEqual(filter);
    expect(isIssueFilterActive(filter)).toBe(true);
  });

  // The Workload banner's link (BR-14a, ADR-0073).
  it("round-trips a team with the unestimated filter", () => {
    const filter: IssueFilter = { teamId: "team-1", hasEstimate: false, openOnly: true };
    expect(parseIssueFilter(issueFilterToQuery(filter))).toEqual(filter);
  });

  it("writes only the side that wins", () => {
    const q = issueFilterToQuery({ due: "NONE", dueTo: "2026-12-31", unassigned: true, assigneeId: "u1" });
    expect(q.toString()).toBe("assigneeId=u1&due=NONE");
    expect(issueFilterToQuery({ epicId: "e1", noEpic: true }).toString()).toBe("epicId=e1");
    expect(issueFilterToQuery({ teamId: "t1", noTeam: true }).toString()).toBe("teamId=t1");
  });

  it("refuses a value it doesn't know, so an API client never gets an unfiltered list", () => {
    for (const bad of ["due=SOON", "dueFrom=2026-02-31", "dueTo=tomorrow", "type=EPICFAIL", "completedFrom=last-week"]) {
      expect(() => parseIssueFilter(new URLSearchParams(bad)), bad).toThrow();
    }
  });

  it("reads an empty or half-empty parameter as no constraint", () => {
    const q = new URLSearchParams("due=&dueTo=&unassigned=false&projectIds=&labelIds=&labelIds=l1");
    expect(parseIssueFilter(q)).toEqual({ labelIds: ["l1"] });
  });

  it("refuses the same values in a stored view", () => {
    expect(issueFilterSchema.safeParse({ due: "SOON" }).success).toBe(false);
    expect(issueFilterSchema.safeParse({ dueFrom: "2026-02-31" }).success).toBe(false);
    expect(issueFilterSchema.safeParse({ dueFrom: "2026-02-28" }).success).toBe(true);
  });

  it("round-trips an empty filter to an empty filter", () => {
    expect(parseIssueFilter(issueFilterToQuery({}))).toEqual({});
    expect(isIssueFilterActive({})).toBe(false);
  });
});

describe("parseIssueFilterLeniently (22_saved_views BR-19)", () => {
  it("drops only the bad value and names it", () => {
    const { filter, dropped } = parseIssueFilterLeniently(
      new URLSearchParams("priority=NOPE&type=BUG&openOnly=true"),
    );
    expect(filter).toEqual({ type: "BUG", openOnly: true });
    expect(dropped).toEqual(["priority"]);
  });

  it("drops several bad values at once", () => {
    const { filter, dropped } = parseIssueFilterLeniently(
      new URLSearchParams("status=MAYBE&dueFrom=2026-13-45&search=login"),
    );
    expect(filter).toEqual({ search: "login" });
    expect(dropped.sort()).toEqual(["dueFrom", "status"]);
  });

  it("drops nothing from a good link", () => {
    expect(parseIssueFilterLeniently(new URLSearchParams("due=OVERDUE"))).toEqual({
      filter: { due: "OVERDUE" },
      dropped: [],
    });
  });
});

describe("start dates (04_issues BR-20)", () => {
  it("refuses a start day that is not a real date", () => {
    expect(() => parseIssueFilter(new URLSearchParams("startFrom=2026-02-31"))).toThrow();
  });

  it("drops a bad start day from a link and names it", () => {
    expect(parseIssueFilterLeniently(new URLSearchParams("startFrom=nope&due=TODAY"))).toEqual({
      filter: { due: "TODAY" },
      dropped: ["startFrom"],
    });
  });
});

describe("scope=all (22_saved_views BR-2b, ADR-0098)", () => {
  it("reads only the word all, and round-trips through the query string", () => {
    expect(parseIssueFilter(new URLSearchParams("scope=all&openOnly=true"))).toEqual({ scope: "all", openOnly: true });
    expect(parseIssueFilter(new URLSearchParams("scope=everything"))).toEqual({});
    expect(issueFilterToQuery({ scope: "all", openOnly: true }).get("scope")).toBe("all");
  });

  it("is kept in a stored filter, and anything else is refused there", () => {
    expect(issueFilterSchema.parse({ scope: "all" })).toEqual({ scope: "all" });
    expect(issueFilterSchema.safeParse({ scope: "mine" }).success).toBe(false);
  });
});

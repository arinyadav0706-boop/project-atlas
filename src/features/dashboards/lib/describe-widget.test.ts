import { describe, expect, it } from "vitest";
import { describeWidget, filterPhrases, statIcon } from "@/features/dashboards/lib/describe-widget";
import * as ms from "@/shared/components/icons/material-symbols.generated";

describe("describeWidget", () => {
  const base = { breakdownBy: null, sort: null, projectsInScope: 3, currentUserId: "me" } as const;

  it("reads like Stitch 17's footers", () => {
    expect(describeWidget({ ...base, type: "STAT", filter: { type: "BUG", openOnly: true } })).toBe(
      "type = Bug · not Done · 3 projects",
    );
    expect(
      describeWidget({ ...base, type: "BREAKDOWN", breakdownBy: "STATUS", filter: { openOnly: true } }),
    ).toBe("not Done · by status · 3 projects");
    expect(describeWidget({ ...base, type: "LIST", sort: "CREATED_ASC", filter: { type: "BUG" } })).toBe(
      "type = Bug · oldest first · 3 projects",
    );
  });

  it("says what an empty filter counts, and the default list order", () => {
    expect(describeWidget({ ...base, type: "LIST", projectsInScope: 1, filter: {} })).toBe(
      "all issues · recently updated · 1 project",
    );
  });

  it("puts who and when before the status, like Stitch 17", () => {
    expect(
      describeWidget({ ...base, type: "STAT", filter: { unassigned: true, openOnly: true } }),
    ).toBe("no assignee · not Done · 3 projects");
    expect(
      describeWidget({ ...base, type: "STAT", filter: { dueTo: "2026-11-22", openOnly: true } }),
    ).toBe("due by Sun Nov 22 · not Done · 3 projects");
  });

  it("says a card reading every active project does (FILT-21)", () => {
    expect(describeWidget({ ...base, type: "STAT", projectsInScope: 40, filter: { scope: "all", openOnly: true } })).toBe(
      "not Done · all 40 active projects",
    );
  });

  it("names a status over the coarse not-Done, and me over one person", () => {
    expect(filterPhrases({ status: "IN_REVIEW", openOnly: true, assigneeId: "me" }, "me")).toEqual([
      "assigned to me",
      "status = In review",
    ]);
    expect(filterPhrases({ unassigned: true, dueTo: "2026-11-22" }, "me")).toEqual([
      "no assignee",
      "due by Sun Nov 22",
    ]);
  });

  it("says no team, unless a named team wins over it (RP-22)", () => {
    expect(filterPhrases({ noTeam: true }, "me")).toEqual(["no team"]);
    expect(filterPhrases({ noTeam: true, teamId: "t1" }, "me")).toEqual(["one team"]);
  });
});

describe("statIcon", () => {
  it("picks the clearest subject of the filter", () => {
    expect(statIcon({ type: "BUG", due: "THIS_WEEK" }).icon).toBe(ms.bug_report_fill1);
    expect(statIcon({ due: "THIS_WEEK", unassigned: true }).icon).toBe(ms.calendar_today_fill1);
    expect(statIcon({ unassigned: true }).icon).toBe(ms.person_fill1);
    expect(statIcon({}).icon).toBe(ms.tag);
  });
});

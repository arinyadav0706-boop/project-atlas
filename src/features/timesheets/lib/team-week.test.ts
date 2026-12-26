import { describe, expect, it } from "vitest";
import { isOverdue, teamSummary } from "./team-week";

describe("isOverdue (38 BR-16)", () => {
  it("flags weeks that still need their owner once the deadline has passed", () => {
    for (const s of ["NOT_STARTED", "DRAFT", "RETURNED"] as const) {
      expect(isOverdue(s, true)).toBe(true);
      expect(isOverdue(s, false)).toBe(false);
    }
  });

  it("never flags a submitted or approved week", () => {
    expect(isOverdue("SUBMITTED", true)).toBe(false);
    expect(isOverdue("APPROVED", true)).toBe(false);
  });
});

describe("teamSummary (38 BR-18)", () => {
  it("adds up to People, with drafts and missing weeks as Not submitted", () => {
    const counts = new Map([
      ["DRAFT", 1],
      ["SUBMITTED", 5],
      ["RETURNED", 1],
      ["APPROVED", 19],
    ]);
    const s = teamSummary(30, counts, true);
    // Overdue = not submitted + returned past the deadline: the rows' rule (T-14).
    expect(s).toEqual({ people: 30, notSubmitted: 5, overdue: 6, waiting: 5, returned: 1, approved: 19 });
    expect(s.notSubmitted + s.waiting + s.returned + s.approved).toBe(s.people);
  });

  it("counts the same weeks as the rows' Overdue chips (T-14)", () => {
    const statuses = ["NOT_STARTED", "DRAFT", "RETURNED", "SUBMITTED", "APPROVED"] as const;
    const chips = statuses.filter((st) => isOverdue(st, true)).length;
    const counts = new Map([["DRAFT", 1], ["RETURNED", 1], ["SUBMITTED", 1], ["APPROVED", 1]]);
    expect(teamSummary(statuses.length, counts, true).overdue).toBe(chips);
  });

  it("has nothing overdue before the deadline", () => {
    expect(teamSummary(3, new Map(), false).overdue).toBe(0);
    expect(teamSummary(3, new Map(), false).notSubmitted).toBe(3);
  });
});

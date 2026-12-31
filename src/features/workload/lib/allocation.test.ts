import { describe, expect, it } from "vitest";
import { buildHorizon } from "@/features/scheduling/lib/weeks";
import { allocateIssue, minutesIn, type IssueAllocation } from "./allocation";

// One issue's place on the grid (21_workload BR-13, BR-22). The chain and the
// spreading are pinned in features/scheduling; these pin that one allocation
// accounts for every minute exactly once, and says where it came from.

// A Thursday. Horizon: Aug 3–7, Aug 10–14, Aug 17–21, Aug 24–28.
const NOW = new Date("2026-08-06T00:00:00.000Z");
const HORIZON = buildHorizon(NOW, 4);
const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const total = (a: IssueAllocation) =>
  a.overdue + a.weeks.reduce((s, m) => s + m, 0) + a.later + a.unscheduled;

describe("allocateIssue", () => {
  it("puts undated work in Unscheduled, whole", () => {
    const a = allocateIssue({ dueDate: null, sprint: null }, 300, HORIZON, NOW, 5);
    expect(a).toEqual({ overdue: 0, weeks: [0, 0, 0, 0], later: 0, unscheduled: 300, inferred: false });
  });

  it("puts a missed due date in Overdue, whole", () => {
    const a = allocateIssue({ dueDate: utc("2026-08-04"), sprint: null }, 300, HORIZON, NOW, 5);
    expect(a.overdue).toBe(300);
    expect(total(a)).toBe(300);
    expect(a.inferred).toBe(false);
  });

  it("spreads a due date from today across the weeks it spans", () => {
    // Thu 6 → Fri 21 Aug: 2 + 5 + 5 working days.
    const a = allocateIssue({ dueDate: utc("2026-08-21"), sprint: null }, 1200, HORIZON, NOW, 5);
    expect(a.weeks).toEqual([200, 500, 500, 0]);
    expect(total(a)).toBe(1200);
  });

  it("marks sprint-dated work as inferred, and sends an ended sprint to Overdue", () => {
    const spread = allocateIssue(
      { dueDate: null, sprint: { startDate: utc("2026-08-03"), endDate: utc("2026-08-14") } },
      1000,
      HORIZON,
      NOW,
      5,
    );
    expect(spread.inferred).toBe(true);
    expect(spread.weeks[0]! + spread.weeks[1]!).toBe(1000);
    expect(spread.weeks[0]).toBeGreaterThan(0);
    expect(spread.weeks[1]).toBeGreaterThan(0);

    const ended = allocateIssue(
      { dueDate: null, sprint: { startDate: utc("2026-07-20"), endDate: utc("2026-07-31") } },
      400,
      HORIZON,
      NOW,
      5,
    );
    expect(ended).toMatchObject({ overdue: 400, inferred: true });
  });

  it("holds effort past the last column in Later", () => {
    const a = allocateIssue({ dueDate: utc("2026-10-30"), sprint: null }, 6000, HORIZON, NOW, 5);
    expect(a.later).toBeGreaterThan(0);
    expect(total(a)).toBe(6000);
  });
});

describe("minutesIn", () => {
  const a: IssueAllocation = { overdue: 1, weeks: [2, 3, 4, 5], later: 6, unscheduled: 7, inferred: false };

  it("reads the column a cell names", () => {
    expect(minutesIn(a, { kind: "overdue" })).toBe(1);
    expect(minutesIn(a, { kind: "week", index: 2 })).toBe(4);
    expect(minutesIn(a, { kind: "later" })).toBe(6);
    expect(minutesIn(a, { kind: "unscheduled" })).toBe(7);
  });

  it("reads 0 for a week past the allocation", () => {
    expect(minutesIn(a, { kind: "week", index: 9 })).toBe(0);
  });

  it("reads the Total column as every column summed (BR-23)", () => {
    expect(minutesIn(a, { kind: "total" })).toBe(28);
    // And for a real allocation that is the issue's whole remaining (BR-14).
    const spread = allocateIssue({ dueDate: utc("2026-10-30"), sprint: null }, 6000, HORIZON, NOW, 5);
    expect(minutesIn(spread, { kind: "total" })).toBe(6000);
  });
});

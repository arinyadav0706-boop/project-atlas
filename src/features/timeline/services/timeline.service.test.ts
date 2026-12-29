import { describe, expect, it } from "vitest";
import { spanOf, toDayString, unionSpan } from "@/features/timeline/lib/scale";
import { rollUpSpan } from "./timeline.service";

// PERF-31: the epic roll-up comes from the database's min/max over the
// children, not from each child's span. It must be the same span.

const d = (iso: string) => new Date(iso);
type Child = { startDate: Date | null; dueDate: Date };

function fromAggregates(children: Child[]) {
  const starts = children.map((c) => c.startDate).filter((x): x is Date => x !== null);
  const dues = children.map((c) => c.dueDate);
  const min = (xs: Date[]) => (xs.length ? new Date(Math.min(...xs.map((x) => x.getTime()))) : null);
  const max = (xs: Date[]) => (xs.length ? new Date(Math.max(...xs.map((x) => x.getTime()))) : null);
  return rollUpSpan({ startDate: min(starts), dueDate: min(dues) }, { dueDate: max(dues) });
}

function fromSpans(children: Child[]) {
  return unionSpan(children.map((c) => spanOf(c)!));
}

const days = (s: { start: Date; end: Date } | null) =>
  s ? [toDayString(s.start), toDayString(s.end)] : null;

describe("rollUpSpan (28_timeline BR-6)", () => {
  it("has nothing to span without a dated child", () => {
    expect(rollUpSpan({ startDate: null, dueDate: null }, { dueDate: null })).toBeNull();
  });

  it.each<[string, Child[]]>([
    ["one child, no start", [{ startDate: null, dueDate: d("2026-09-10T00:00:00Z") }]],
    ["a start before its due date", [{ startDate: d("2026-09-01T00:00:00Z"), dueDate: d("2026-09-10T00:00:00Z") }]],
    [
      "a start after its due date counts as the due date",
      [
        { startDate: d("2026-09-20T00:00:00Z"), dueDate: d("2026-09-12T00:00:00Z") },
        { startDate: null, dueDate: d("2026-09-15T00:00:00Z") },
      ],
    ],
    [
      "late on a day still counts as that day",
      [
        { startDate: d("2026-09-03T23:30:00Z"), dueDate: d("2026-09-03T00:00:00Z") },
        { startDate: null, dueDate: d("2026-09-08T23:59:00Z") },
      ],
    ],
    [
      "the earliest due date beats every start",
      [
        { startDate: d("2026-09-05T00:00:00Z"), dueDate: d("2026-09-09T00:00:00Z") },
        { startDate: null, dueDate: d("2026-09-02T12:00:00Z") },
      ],
    ],
  ])("matches the union of the children's spans: %s", (_, children) => {
    expect(days(fromAggregates(children))).toEqual(days(fromSpans(children)));
  });
});

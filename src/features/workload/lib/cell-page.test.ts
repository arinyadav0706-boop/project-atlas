import { describe, expect, it } from "vitest";
import { decodeCellCursor, encodeCellCursor, pageAfter, sortShares } from "./cell-page";

// One page of a cell's list (21_workload BR-22, WL-13): a keyset over the
// list's own order, so following the cursors visits every issue once.

const share = (id: string, key: string, minutes: number) => ({ minutes, issue: { id, key } });

describe("sortShares", () => {
  it("orders most minutes first, then key as read (A-2 before A-10), then id", () => {
    const sorted = sortShares([
      share("c", "A-10", 60),
      share("b", "A-2", 60),
      share("a", "B-1", 90),
      share("e", "A-2", 60),
    ]);
    expect(sorted.map((p) => p.issue.id)).toEqual(["a", "b", "e", "c"]);
  });
});

describe("pageAfter", () => {
  const list = sortShares(Array.from({ length: 123 }, (_, n) => share(`i${n}`, `K-${n}`, 10 + (n % 7))));

  it("walks every issue exactly once, in order, then stops", () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const after: ReturnType<typeof decodeCellCursor> = cursor ? decodeCellCursor(cursor) : null;
      const { page, nextCursor }: ReturnType<typeof pageAfter<(typeof list)[number]>> = pageAfter(list, after);
      expect(page.length).toBeLessThanOrEqual(50);
      seen.push(...page.map((p) => p.issue.id));
      cursor = nextCursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual(list.map((p) => p.issue.id));
    expect(new Set(seen).size).toBe(123);
  });

  it("has no next page when the list fits, or ends exactly on a page", () => {
    expect(pageAfter(list.slice(0, 50), null).nextCursor).toBeNull();
    expect(pageAfter([], null)).toEqual({ page: [], nextCursor: null });
  });

  it("resumes after the position even if that issue has gone", () => {
    const first = pageAfter(list, null, 2);
    const without = list.filter((p) => p.issue.id !== first.page[1]!.issue.id);
    const next = pageAfter(without, decodeCellCursor(first.nextCursor!), 2);
    expect(next.page.map((p) => p.issue.id)).toEqual(list.slice(2, 4).map((p) => p.issue.id));
  });
});

describe("the cursor", () => {
  it("round-trips a position and refuses anything it didn't mint", () => {
    expect(decodeCellCursor(encodeCellCursor(share("i1", "A-1", 30)))).toEqual({ minutes: 30, key: "A-1", id: "i1" });
    expect(decodeCellCursor("not-a-cursor")).toBeNull();
    expect(decodeCellCursor(Buffer.from(JSON.stringify({ m: -1, k: "A", i: "x" })).toString("base64url"))).toBeNull();
    expect(decodeCellCursor(Buffer.from(JSON.stringify({ m: 1, k: 2, i: "x" })).toString("base64url"))).toBeNull();
  });
});

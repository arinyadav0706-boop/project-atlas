// One page of a grid cell's or total's list (21_workload BR-22, WL-13). The
// shares exist only after the allocation runs in memory (they need logged time
// and the scheduling chain), so the keyset is applied to the sorted, placed
// list rather than in SQL — still a keyset, never an offset (ADR-0083), so a
// page boundary is a position in the order, not a row count.

export const CELL_PAGE_SIZE = 50;

export interface PlacedShare {
  minutes: number;
  issue: { id: string; key: string };
}

interface Position {
  minutes: number;
  key: string;
  id: string;
}

// Most minutes first, then key as a person reads it (A-2 before A-10), then
// id so two equal keys in different projects still have one order.
function compare(a: Position, b: Position): number {
  return (
    b.minutes - a.minutes ||
    a.key.localeCompare(b.key, undefined, { numeric: true }) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

const position = (p: PlacedShare): Position => ({ minutes: p.minutes, key: p.issue.key, id: p.issue.id });

export function sortShares<T extends PlacedShare>(placed: T[]): T[] {
  return [...placed].sort((a, b) => compare(position(a), position(b)));
}

export function encodeCellCursor(p: PlacedShare): string {
  return Buffer.from(JSON.stringify({ m: p.minutes, k: p.issue.key, i: p.issue.id })).toString("base64url");
}

/** The position a cursor names, or null when it can't be read. */
export function decodeCellCursor(cursor: string): Position | null {
  try {
    const v: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      v &&
      typeof v === "object" &&
      "m" in v &&
      "k" in v &&
      "i" in v &&
      typeof v.m === "number" &&
      Number.isInteger(v.m) &&
      v.m >= 0 &&
      typeof v.k === "string" &&
      typeof v.i === "string"
    ) {
      return { minutes: v.m, key: v.k, id: v.i };
    }
  } catch {
    // Falls through: unreadable.
  }
  return null;
}

/**
 * The page after `after` (from the top when absent) of an already sorted list.
 * Strictly after the position, not after the row: if that issue has since
 * changed or gone, the next page still starts where the last one ended.
 */
export function pageAfter<T extends PlacedShare>(
  sorted: T[],
  after: Position | null,
  size = CELL_PAGE_SIZE,
): { page: T[]; nextCursor: string | null } {
  const start = after ? sorted.findIndex((p) => compare(position(p), after) > 0) : 0;
  if (start < 0) return { page: [], nextCursor: null };
  const page = sorted.slice(start, start + size);
  const more = start + size < sorted.length;
  return { page, nextCursor: more && page.length > 0 ? encodeCellCursor(page.at(-1)!) : null };
}

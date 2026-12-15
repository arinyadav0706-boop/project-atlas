import type { TimelineRowDto } from "@/features/timeline/types/timeline.types";

// Epic groups (28_timeline BR-16, ADR-0070 §1).
//
// Done on the client, over the rows the server already capped: grouping orders
// the bars the cap chose and never changes which. Groups keep the server's
// start order, so the chart still reads left to right top to bottom.

export interface GroupedRow {
  row: TimelineRowDto;
  /** An epic: a group heading, whether or not any child is drawn. */
  head: boolean;
  /** Drawn under its epic, indented. */
  child: boolean;
}

export function groupByEpic(rows: TimelineRowDto[]): GroupedRow[] {
  const drawnEpics = new Set(rows.filter((r) => r.type === "EPIC").map((r) => r.id));
  const childrenOf = new Map<string, TimelineRowDto[]>();
  for (const row of rows) {
    if (row.epicId && drawnEpics.has(row.epicId)) {
      const list = childrenOf.get(row.epicId);
      if (list) list.push(row);
      else childrenOf.set(row.epicId, [row]);
    }
  }

  const grouped: GroupedRow[] = [];
  const loose: GroupedRow[] = [];
  for (const row of rows) {
    if (row.epicId && drawnEpics.has(row.epicId)) continue;
    if (row.type === "EPIC") {
      const children = childrenOf.get(row.id) ?? [];
      grouped.push({ row, head: true, child: false });
      for (const c of children) grouped.push({ row: c, head: false, child: true });
    } else {
      // An issue whose epic is not drawn, or that has none, comes after the
      // groups — under no heading rather than under a wrong one.
      loose.push({ row, head: false, child: false });
    }
  }
  return [...grouped, ...loose];
}

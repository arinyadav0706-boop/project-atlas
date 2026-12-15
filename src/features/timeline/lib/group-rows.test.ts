import { describe, expect, it } from "vitest";
import { groupByEpic } from "@/features/timeline/lib/group-rows";
import type { TimelineRowDto } from "@/features/timeline/types/timeline.types";

function row(key: string, opts: Partial<TimelineRowDto> = {}): TimelineRowDto {
  return {
    id: key,
    key,
    title: key,
    type: "TASK",
    status: "TODO",
    priority: "MEDIUM",
    assignee: null,
    startDate: "2026-08-01",
    dueDate: "2026-08-02",
    version: 1,
    rolledUp: false,
    blockedBy: 0,
    epicId: null,
    ...opts,
  };
}

describe("grouping rows by epic (BR-16)", () => {
  it("puts each drawn epic's children under it, in the server's order", () => {
    const rows = [
      row("A-1", { epicId: "E-2" }),
      row("E-1", { type: "EPIC" }),
      row("A-2"),
      row("E-2", { type: "EPIC" }),
      row("A-3", { epicId: "E-1" }),
      row("A-4", { epicId: "E-2" }),
    ];
    const out = groupByEpic(rows).map((g) => g.row.key);
    expect(out).toEqual(["E-1", "A-3", "E-2", "A-1", "A-4", "A-2"]);
  });

  it("leaves an issue whose epic is not drawn after the groups, unindented", () => {
    const out = groupByEpic([row("A-1", { epicId: "GONE" }), row("E-1", { type: "EPIC" })]);
    expect(out.map((g) => [g.row.key, g.child])).toEqual([
      ["E-1", false],
      ["A-1", false],
    ]);
  });

  it("keeps every row exactly once", () => {
    const rows = [row("E-1", { type: "EPIC" }), row("A-1", { epicId: "E-1" }), row("A-2")];
    expect(groupByEpic(rows)).toHaveLength(rows.length);
    expect(groupByEpic(rows)[0]!.head).toBe(true);
  });
});

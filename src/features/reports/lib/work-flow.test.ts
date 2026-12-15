import { describe, expect, it } from "vitest";
import { buildWorkFlow, pathOf, type WorkFlowRow } from "./work-flow";

// 12_Metrics §9: sent back first, then not started, then straight through.
const row = (over: Partial<WorkFlowRow>): WorkFlowRow => ({
  type: "TASK",
  stage: "TODO",
  sentBack: false,
  leftTodo: false,
  tracked: false,
  count: 1,
  ...over,
});

describe("pathOf", () => {
  it("is sent back whenever history moved it to an earlier stage", () => {
    expect(pathOf(row({ stage: "DONE", sentBack: true, leftTodo: true }))).toBe("SENT_BACK");
    // Reopened and back in To do: still sent back, not "not started".
    expect(pathOf(row({ stage: "TODO", sentBack: true, leftTodo: true }))).toBe("SENT_BACK");
  });

  it("is not started only in To do and never out of it", () => {
    expect(pathOf(row({ stage: "TODO" }))).toBe("NOT_STARTED");
    // Moves between two To do statuses aren't moves between stages.
    expect(pathOf(row({ stage: "TODO", tracked: true }))).toBe("NOT_STARTED");
  });

  it("is straight through otherwise", () => {
    expect(pathOf(row({ stage: "IN_REVIEW", tracked: true, leftTodo: true }))).toBe("STRAIGHT");
    expect(pathOf(row({ stage: "DONE" }))).toBe("STRAIGHT");
  });
});

describe("buildWorkFlow", () => {
  it("returns nothing for an empty project", () => {
    expect(buildWorkFlow([])).toEqual({ total: 0, untracked: 0, flows: [] });
  });

  it("merges rows that land in the same cell and orders type, path, stage", () => {
    const result = buildWorkFlow([
      row({ type: "BUG", stage: "DONE", tracked: true, leftTodo: true, count: 2 }),
      // Untracked, so a different repository row — but the same cell.
      row({ type: "BUG", stage: "DONE", count: 3 }),
      row({ type: "STORY", stage: "TODO", count: 4 }),
      row({ type: "EPIC", stage: "IN_PROGRESS", sentBack: true, tracked: true, leftTodo: true }),
      row({ type: "SUBTASK", stage: "TODO", count: 0 }),
    ]);
    expect(result.flows).toEqual([
      { type: "EPIC", path: "SENT_BACK", stage: "IN_PROGRESS", count: 1 },
      { type: "STORY", path: "NOT_STARTED", stage: "TODO", count: 4 },
      { type: "BUG", path: "STRAIGHT", stage: "DONE", count: 5 },
    ]);
    expect(result.total).toBe(10);
  });

  it("counts issues past To do with no history as untracked, and as straight", () => {
    const result = buildWorkFlow([
      row({ stage: "IN_PROGRESS", count: 2 }),
      row({ stage: "TODO", count: 5 }), // no history in To do is simply not started
      row({ stage: "DONE", tracked: true, leftTodo: true, count: 1 }),
    ]);
    expect(result.untracked).toBe(2);
    expect(result.flows.find((f) => f.stage === "IN_PROGRESS")!.path).toBe("STRAIGHT");
  });

  it("keeps every stage total equal to the issues in it", () => {
    const rows = [
      row({ stage: "TODO", count: 3 }),
      row({ stage: "TODO", sentBack: true, leftTodo: true, tracked: true, count: 1 }),
      row({ type: "BUG", stage: "IN_REVIEW", tracked: true, leftTodo: true, count: 2 }),
    ];
    const { flows } = buildWorkFlow(rows);
    const todo = flows.filter((f) => f.stage === "TODO").reduce((n, f) => n + f.count, 0);
    expect(todo).toBe(4);
  });
});

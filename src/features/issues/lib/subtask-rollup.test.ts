import { describe, expect, it } from "vitest";
import { rollUp } from "./subtask-rollup";

// 26_subtasks BR-11; remaining follows 19_time_tracking BR-6.
describe("rollUp", () => {
  it("is the BR-11 example: 60m parent + 120m subtask, 90m logged → 90m remaining", () => {
    expect(rollUp(60, [{ status: "TODO", estimateMinutes: 120 }], 90)).toEqual({
      total: 1,
      done: 0,
      estimateMinutes: 180,
      loggedMinutes: 90,
      remainingMinutes: 90,
    });
  });

  it("goes negative when the tree is over its estimate", () => {
    expect(rollUp(30, [{ status: "DONE", estimateMinutes: 30 }], 75).remainingMinutes).toBe(-15);
  });

  it("has no remaining when nothing is estimated, even with time logged", () => {
    const progress = rollUp(null, [{ status: "TODO", estimateMinutes: null }], 45);
    expect(progress.estimateMinutes).toBeNull();
    expect(progress.loggedMinutes).toBe(45);
    expect(progress.remainingMinutes).toBeNull();
  });

  it("has no logged or remaining when the logs weren't read (no subtasks)", () => {
    expect(rollUp(60, [])).toMatchObject({ total: 0, estimateMinutes: 60, loggedMinutes: null, remainingMinutes: null });
  });

  it("counts done subtasks by category", () => {
    const progress = rollUp(null, [
      { status: "DONE", estimateMinutes: null },
      { status: "IN_REVIEW", estimateMinutes: null },
    ]);
    expect(progress).toMatchObject({ total: 2, done: 1 });
  });
});

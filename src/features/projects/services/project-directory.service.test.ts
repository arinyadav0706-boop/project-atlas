import { describe, expect, it } from "vitest";
import { percentDone } from "@/features/projects/services/project-directory.service";

describe("percentDone (metric definitions §8)", () => {
  it.each([
    [0, 0, 0],
    [0, 5, 0],
    [2, 3, 67],
    [5, 5, 100],
    // 99.67% rounds up, but one issue is still open.
    [299, 300, 99],
  ])("%i of %i is %i%%", (done, total, percent) => {
    expect(percentDone(done, total)).toBe(percent);
  });
});

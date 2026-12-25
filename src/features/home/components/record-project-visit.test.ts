import { describe, expect, it } from "vitest";
import { isIssuePage } from "./record-project-visit";

describe("isIssuePage", () => {
  it("is the issue page and its Development tab", () => {
    expect(isIssuePage(["issues", "abc"])).toBe(true);
    expect(isIssuePage(["issues", "abc", "development"])).toBe(true);
  });

  it("is not the list, a comment link or another project page", () => {
    expect(isIssuePage(["issues", "(list)"])).toBe(false);
    expect(isIssuePage(["issues"])).toBe(false);
    expect(isIssuePage(["issues", "abc", "comments", "c1"])).toBe(false);
    expect(isIssuePage(["board"])).toBe(false);
    expect(isIssuePage([])).toBe(false);
  });
});

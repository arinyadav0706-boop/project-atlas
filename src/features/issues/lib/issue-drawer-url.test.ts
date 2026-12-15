import { describe, expect, it } from "vitest";
import { withDrawerIssue } from "./issue-drawer-url";

describe("withDrawerIssue", () => {
  it("adds the key and keeps the list's own query", () => {
    expect(withDrawerIssue("/projects/p/issues", "?sort=KEY_ASC", "PL-1")).toBe(
      "/projects/p/issues?sort=KEY_ASC&issue=PL-1",
    );
  });

  it("replaces an open issue rather than adding a second", () => {
    expect(withDrawerIssue("/projects/p/board", "issue=PL-1", "PL-2")).toBe(
      "/projects/p/board?issue=PL-2",
    );
  });

  it("closes to the bare path when nothing else was in the query", () => {
    expect(withDrawerIssue("/projects/p/board", "?issue=PL-1", null)).toBe(
      "/projects/p/board",
    );
  });
});

import { describe, expect, it } from "vitest";
import { commentPermalink } from "./permalink";

describe("commentPermalink", () => {
  it("opens a root comment's own thread", () => {
    expect(commentPermalink("p1", "i1", { id: "c1", parentCommentId: null })).toBe(
      "/projects/p1/issues/i1/comments/c1",
    );
  });

  it("opens a reply inside its root's thread, since a reply has no page of its own", () => {
    expect(commentPermalink("p1", "i1", { id: "r1", parentCommentId: "c1" })).toBe(
      "/projects/p1/issues/i1/comments/c1#comment-r1",
    );
  });
});

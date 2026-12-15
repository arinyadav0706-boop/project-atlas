import { describe, expect, it } from "vitest";
import { parseBoardView, parseLane } from "./board.schemas";

describe("parseLane (05_board BR-11)", () => {
  it("takes a priority only for a priority lane", () => {
    expect(parseLane("PRIORITY", "HIGHEST")).toBe("HIGHEST");
    expect(() => parseLane("PRIORITY", "URGENT")).toThrow();
  });

  it("takes an id or none for person and epic lanes, bounded", () => {
    expect(parseLane("ASSIGNEE", "none")).toBe("none");
    expect(parseLane("EPIC", "ckabc123")).toBe("ckabc123");
    expect(() => parseLane("ASSIGNEE", "x".repeat(65))).toThrow();
    expect(() => parseLane("EPIC", "  ")).toThrow();
  });

  it("refuses a lane on an ungrouped board", () => {
    expect(() => parseLane("NONE", "none")).toThrow("A lane needs a group.");
  });
});

describe("parseBoardView", () => {
  it("defaults to Rank and no grouping", () => {
    expect(parseBoardView(new URLSearchParams())).toEqual({ sort: "RANK", group: "NONE" });
  });

  it("refuses a sort the board doesn't offer rather than failing", () => {
    expect(parseBoardView(new URLSearchParams("sort=KEY_ASC")).sort).toBe("RANK");
  });
});

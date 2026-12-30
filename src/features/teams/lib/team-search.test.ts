import { describe, expect, it } from "vitest";
import { parentOptionsUrl, teamsUrl } from "./team-search";

describe("teamsUrl (20_teams BR-12)", () => {
  it("leaves defaults out", () => {
    expect(teamsUrl()).toBe("/api/admin/teams");
    expect(teamsUrl({ q: "  ", page: 1, pageSize: 25, collapsed: [] })).toBe("/api/admin/teams");
  });

  it("carries the words, page, size and collapsed teams, the latter sorted so one set is one URL", () => {
    expect(teamsUrl({ page: 3, pageSize: 10, collapsed: ["b", "a"] })).toBe(
      "/api/admin/teams?page=3&pageSize=10&collapsed=a%2Cb",
    );
    expect(teamsUrl({ collapsed: ["a", "b"] })).toBe(teamsUrl({ collapsed: ["b", "a"] }));
  });

  it("drops what is collapsed under a search, which is flat", () => {
    expect(teamsUrl({ q: " pay ", collapsed: ["a"] })).toBe("/api/admin/teams?q=pay");
  });
});

describe("parentOptionsUrl (BR-4, BR-12)", () => {
  it("names the team being edited, and the chosen parent", () => {
    expect(parentOptionsUrl(null)).toBe("/api/admin/teams/parent-options");
    expect(parentOptionsUrl("t1")).toBe("/api/admin/teams/parent-options?teamId=t1");
    expect(parentOptionsUrl("t1", { q: "plat", ids: ["p1", null] })).toBe(
      "/api/admin/teams/parent-options?q=plat&ids=p1&teamId=t1",
    );
  });
});

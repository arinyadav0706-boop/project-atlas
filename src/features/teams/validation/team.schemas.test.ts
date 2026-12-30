import { describe, expect, it } from "vitest";
import { teamListQuerySchema, teamParentOptionsQuerySchema } from "./team.schemas";

// Admin Teams' queries (20_teams BR-12, Validation; FILT-31).

describe("teamListQuerySchema", () => {
  it("defaults to the first page of 25", () => {
    expect(teamListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
  });

  it("trims the words and dedupes the collapsed ids", () => {
    expect(teamListQuerySchema.parse({ q: " pay ", page: "2", pageSize: "10", collapsed: "a, b,,a" })).toEqual({
      q: "pay",
      page: 2,
      pageSize: 10,
      collapsed: ["a", "b"],
    });
  });

  it("refuses a NUL, long words, a page below 1, a size out of range and too many collapsed teams", () => {
    expect(teamListQuerySchema.safeParse({ q: "a\u0000b" }).success).toBe(false);
    expect(teamListQuerySchema.safeParse({ q: "x".repeat(81) }).success).toBe(false);
    expect(teamListQuerySchema.safeParse({ page: "0" }).success).toBe(false);
    expect(teamListQuerySchema.safeParse({ pageSize: "101" }).success).toBe(false);
    const many = Array.from({ length: 201 }, (_, i) => `t${i}`).join(",");
    expect(teamListQuerySchema.safeParse({ collapsed: many }).success).toBe(false);
  });
});

describe("teamParentOptionsQuerySchema", () => {
  it("defaults to a page of 50", () => {
    expect(teamParentOptionsQuerySchema.parse({})).toEqual({ take: 50 });
  });

  it("reads the team being edited, the words and the chosen ids", () => {
    expect(teamParentOptionsQuerySchema.parse({ teamId: "t1", q: " eng ", ids: "p1,p1" })).toEqual({
      teamId: "t1",
      q: "eng",
      take: 50,
      ids: ["p1"],
    });
  });

  it("refuses too many ids and a size out of range", () => {
    const many = Array.from({ length: 21 }, (_, i) => `t${i}`).join(",");
    expect(teamParentOptionsQuerySchema.safeParse({ ids: many }).success).toBe(false);
    expect(teamParentOptionsQuerySchema.safeParse({ take: "0" }).success).toBe(false);
    expect(teamParentOptionsQuerySchema.safeParse({ teamId: "" }).success).toBe(false);
  });
});

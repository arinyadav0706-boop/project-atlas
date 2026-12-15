import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, HOME_ROWS, isDefaultLayout, normalizeLayout } from "@/features/home/lib/home-layout";
import { homeLayoutSchema } from "@/features/home/validation/home-layout.schemas";

describe("normalizeLayout (forgiving read)", () => {
  it("gives the default for nothing or junk", () => {
    expect(normalizeLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout({ rows: "x", hidden: 3 })).toEqual(DEFAULT_LAYOUT);
  });

  it("keeps a saved order and hidden panels", () => {
    const rows = ["work", "summary", "sprint", "team", "projects", "activity"];
    expect(normalizeLayout({ rows, hidden: ["myWeek"] })).toEqual({ rows, hidden: ["myWeek"] });
  });

  it("drops unknown ids and repeats", () => {
    const layout = normalizeLayout({
      rows: ["work", "focus", "work", "summary", "sprint", "team", "projects", "activity"],
      hidden: ["continueWorking", "myWeek", "myWeek"],
    });
    expect(layout.rows).toEqual(["work", "summary", "sprint", "team", "projects", "activity"]);
    expect(layout.hidden).toEqual(["myWeek"]);
  });

  it("puts a row missing from an old save back in its default place", () => {
    // Saved before a "team" row existed: it returns ahead of "projects".
    const layout = normalizeLayout({ rows: ["activity", "summary", "sprint", "work", "projects"], hidden: [] });
    expect(layout.rows).toEqual(["activity", "summary", "sprint", "work", "team", "projects"]);
  });
});

describe("isDefaultLayout", () => {
  it("is true only for the default order with nothing hidden", () => {
    expect(isDefaultLayout(DEFAULT_LAYOUT)).toBe(true);
    expect(isDefaultLayout({ rows: [...HOME_ROWS], hidden: ["approvals"] })).toBe(false);
    expect(isDefaultLayout({ rows: [...HOME_ROWS].reverse(), hidden: [] })).toBe(false);
  });
});

describe("homeLayoutSchema (strict write)", () => {
  it("accepts the six rows once each", () => {
    expect(homeLayoutSchema.safeParse({ rows: [...HOME_ROWS].reverse(), hidden: ["myWeek"] }).success).toBe(true);
  });
  it("refuses a missing, repeated or unknown row", () => {
    expect(homeLayoutSchema.safeParse({ rows: HOME_ROWS.slice(1), hidden: [] }).success).toBe(false);
    expect(
      homeLayoutSchema.safeParse({ rows: ["work", "work", "sprint", "team", "projects", "activity"], hidden: [] }).success,
    ).toBe(false);
    expect(
      homeLayoutSchema.safeParse({ rows: ["focus", "work", "sprint", "team", "projects", "activity"], hidden: [] }).success,
    ).toBe(false);
  });
  it("refuses an unknown or repeated hidden panel", () => {
    expect(homeLayoutSchema.safeParse({ rows: [...HOME_ROWS], hidden: ["focus"] }).success).toBe(false);
    expect(homeLayoutSchema.safeParse({ rows: [...HOME_ROWS], hidden: ["myWeek", "myWeek"] }).success).toBe(false);
  });
});

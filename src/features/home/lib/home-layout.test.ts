import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, HOME_ROWS, isDefaultLayout, moveRow, normalizeLayout } from "@/features/home/lib/home-layout";
import { homeLayoutSchema } from "@/features/home/validation/home-layout.schemas";

describe("normalizeLayout (forgiving read)", () => {
  it("gives the default for nothing or junk", () => {
    expect(normalizeLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout({ rows: "x", hidden: 3 })).toEqual(DEFAULT_LAYOUT);
  });

  it("keeps a saved order and hidden panels", () => {
    const rows = ["work", "summary", "day", "load", "sprint", "team", "projects", "activity"];
    expect(normalizeLayout({ rows, hidden: ["myWeek", "myDay"] })).toEqual({ rows, hidden: ["myDay", "myWeek"] });
  });

  it("drops unknown ids and repeats", () => {
    const layout = normalizeLayout({
      rows: ["work", "focus", "work", "summary", "day", "load", "sprint", "team", "projects", "activity"],
      hidden: ["continueWorking", "myWeek", "myWeek"],
    });
    expect(layout.rows).toEqual(["work", "summary", "day", "load", "sprint", "team", "projects", "activity"]);
    expect(layout.hidden).toEqual(["myWeek"]);
  });

  it("puts a row missing from an old save back in its default place", () => {
    // Saved before a "team" row existed: it returns ahead of "projects".
    const layout = normalizeLayout({ rows: ["activity", "summary", "sprint", "work", "projects"], hidden: [] });
    expect(layout.rows).toEqual(["activity", "summary", "day", "load", "sprint", "work", "team", "projects"]);
  });

  it("gives a six-row save from before My Day the day row under Summary (ADR-0093 §6)", () => {
    const layout = normalizeLayout({ rows: ["work", "summary", "sprint", "team", "projects", "activity"], hidden: ["myWeek"] });
    expect(layout.rows).toEqual(["work", "summary", "day", "load", "sprint", "team", "projects", "activity"]);
    expect(layout.hidden).toEqual(["myWeek"]);
  });

  it("gives a seven-row save from before Team load the load row under My Day (ADR-0100)", () => {
    const layout = normalizeLayout({
      rows: ["summary", "day", "sprint", "work", "team", "projects", "activity"],
      hidden: ["teamTimesheets"],
    });
    expect(layout.rows).toEqual(["summary", "day", "load", "sprint", "work", "team", "projects", "activity"]);
    expect(layout.hidden).toEqual(["teamTimesheets"]);
  });

  it("puts Team load ahead of whatever row the person moved the sprint row behind", () => {
    // The row goes in front of the first saved row that follows it by default.
    const layout = normalizeLayout({ rows: ["work", "summary", "sprint", "day", "team", "projects", "activity"], hidden: [] });
    expect(layout.rows).toEqual(["work", "summary", "load", "sprint", "day", "team", "projects", "activity"]);
  });

  it("puts My Day second and Team load third by default", () => {
    expect(DEFAULT_LAYOUT.rows.slice(0, 3)).toEqual(["summary", "day", "load"]);
  });
});

describe("moveRow (Customize's Move up / Move down)", () => {
  const all = () => true;
  const noLoad = (row: string) => row !== "load";

  it("swaps with the neighbour when every row is listed", () => {
    expect(moveRow(HOME_ROWS, 1, 1, all)!.slice(0, 3)).toEqual(["summary", "load", "day"]);
    expect(moveRow(HOME_ROWS, 0, -1, all)).toBeNull();
    expect(moveRow(HOME_ROWS, HOME_ROWS.length - 1, 1, all)).toBeNull();
  });

  it("steps over a row the viewer has no panel in, both ways", () => {
    // My Day down for a member passes the unlisted Team load row.
    expect(moveRow(HOME_ROWS, 1, 1, noLoad)!.slice(0, 4)).toEqual(["summary", "load", "sprint", "day"]);
    expect(moveRow(HOME_ROWS, 3, -1, noLoad)!.slice(0, 4)).toEqual(["summary", "sprint", "day", "load"]);
  });

  it("is null when only unlisted rows lie that way", () => {
    const rows = ["load", "summary", "day", "sprint", "work", "team", "projects", "activity"] as const;
    expect(moveRow(rows, 1, -1, noLoad)).toBeNull();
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
  it("accepts every row once each", () => {
    expect(homeLayoutSchema.safeParse({ rows: [...HOME_ROWS].reverse(), hidden: ["myWeek"] }).success).toBe(true);
  });
  it("refuses a missing, repeated or unknown row", () => {
    expect(homeLayoutSchema.safeParse({ rows: HOME_ROWS.slice(1), hidden: [] }).success).toBe(false);
    expect(
      homeLayoutSchema.safeParse({ rows: ["work", "work", "day", "load", "sprint", "team", "projects", "activity"], hidden: [] }).success,
    ).toBe(false);
    expect(
      homeLayoutSchema.safeParse({ rows: ["focus", "work", "day", "load", "sprint", "team", "projects", "activity"], hidden: [] }).success,
    ).toBe(false);
  });
  it("refuses a seven-row save from before Team load", () => {
    expect(homeLayoutSchema.safeParse({ rows: HOME_ROWS.filter((r) => r !== "load"), hidden: [] }).success).toBe(false);
  });
  it("refuses an unknown or repeated hidden panel", () => {
    expect(homeLayoutSchema.safeParse({ rows: [...HOME_ROWS], hidden: ["focus"] }).success).toBe(false);
    expect(homeLayoutSchema.safeParse({ rows: [...HOME_ROWS], hidden: ["myWeek", "myWeek"] }).success).toBe(false);
  });
});

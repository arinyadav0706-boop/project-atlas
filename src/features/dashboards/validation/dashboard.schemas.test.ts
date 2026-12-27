import { describe, expect, it } from "vitest";
import {
  defaultDeliveryOptions,
  isDeliveryWidgetType,
  parseStoredDeliveryOptions,
  setWidgetsSchema,
  widgetSchema,
} from "@/features/dashboards/validation/dashboard.schemas";

// Delivery cards' options (25_dashboards BR-15, ADR-0097): one strict shape
// per type, kept in the widget's `filter` JSON.

describe("delivery card options", () => {
  it("fills the Delivery page's defaults: 12 weeks, every project and team", () => {
    const parsed = widgetSchema.parse({ title: "Throughput", type: "THROUGHPUT", options: {} });
    expect(parsed).toMatchObject({ type: "THROUGHPUT", width: "SMALL", options: { weeks: 12, projectId: null, teamId: null } });
  });

  it("defaults a rollup to by project", () => {
    const parsed = widgetSchema.parse({ title: "Rollup", type: "DELIVERY_ROLLUP", options: { weeks: 26 } });
    expect(parsed).toMatchObject({ options: { weeks: 26, groupBy: "PROJECT", projectId: null, teamId: null } });
  });

  it("takes only the page's ranges", () => {
    expect(widgetSchema.safeParse({ title: "T", type: "CYCLE_TIME", options: { weeks: 5 } }).success).toBe(false);
    expect(widgetSchema.safeParse({ title: "T", type: "CYCLE_TIME", options: { weeks: "12" } }).success).toBe(false);
    for (const weeks of [4, 12, 26]) {
      expect(widgetSchema.safeParse({ title: "T", type: "CYCLE_TIME", options: { weeks } }).success).toBe(true);
    }
  });

  it("rejects a key the type doesn't define", () => {
    // A trend has no grouping; only the rollup does.
    expect(widgetSchema.safeParse({ title: "T", type: "THROUGHPUT", options: { groupBy: "TEAM" } }).success).toBe(false);
    expect(widgetSchema.safeParse({ title: "T", type: "DELIVERY_ROLLUP", options: { groupBy: "STATUS" } }).success).toBe(false);
    expect(widgetSchema.safeParse({ title: "T", type: "DELIVERY_ROLLUP", options: { colour: "red" } }).success).toBe(false);
  });

  it("requires options on a delivery card", () => {
    expect(widgetSchema.safeParse({ title: "T", type: "THROUGHPUT" }).success).toBe(false);
  });

  it("refuses an issue card's settings on a delivery card, and the reverse", () => {
    const bad = [
      { title: "T", type: "THROUGHPUT", options: {}, filter: { type: "BUG" } },
      { title: "T", type: "THROUGHPUT", options: {}, savedViewId: "v1" },
      { title: "T", type: "THROUGHPUT", options: {}, breakdownBy: "STATUS" },
      { title: "T", type: "THROUGHPUT", options: {}, sort: "CREATED_ASC" },
      { title: "T", type: "STAT", options: { weeks: 12 } },
    ];
    for (const input of bad) expect(widgetSchema.safeParse(input).success, JSON.stringify(input)).toBe(false);
    // The dialog sends every field, empty: that is fine.
    expect(
      widgetSchema.safeParse({
        title: "T",
        type: "THROUGHPUT",
        options: { weeks: 4 },
        filter: {},
        savedViewId: null,
        breakdownBy: null,
        sort: null,
      }).success,
    ).toBe(true);
  });

  it("still applies the breakdown rule to the issue cards", () => {
    expect(widgetSchema.safeParse({ title: "T", type: "BREAKDOWN" }).success).toBe(false);
    expect(widgetSchema.safeParse({ title: "T", type: "BREAKDOWN", breakdownBy: "STATUS" }).success).toBe(true);
    expect(widgetSchema.safeParse({ title: "T", type: "STAT", breakdownBy: "STATUS" }).success).toBe(false);
  });

  it("validates a whole set with mixed cards", () => {
    const parsed = setWidgetsSchema.parse({
      widgets: [
        { title: "Open", type: "STAT" },
        { title: "By team", type: "DELIVERY_ROLLUP", width: "LARGE", options: { groupBy: "TEAM", teamId: "t1" } },
      ],
    });
    expect(parsed.widgets[1]).toMatchObject({ options: { groupBy: "TEAM", teamId: "t1", projectId: null, weeks: 12 } });
  });
});

describe("stored options (BR-12 posture)", () => {
  it("reads what was stored", () => {
    expect(parseStoredDeliveryOptions("DELIVERY_ROLLUP", { weeks: 4, projectId: "p1", teamId: null, groupBy: "TEAM" })).toEqual({
      options: { weeks: 4, projectId: "p1", teamId: null, groupBy: "TEAM" },
      corrupt: false,
    });
    expect(parseStoredDeliveryOptions("THROUGHPUT", { weeks: 26, projectId: null, teamId: "t1" })).toEqual({
      options: { weeks: 26, projectId: null, teamId: "t1", groupBy: null },
      corrupt: false,
    });
  });

  it("opens a row that no longer parses on the defaults, and says so", () => {
    expect(parseStoredDeliveryOptions("CYCLE_TIME", { weeks: 9 })).toEqual({
      options: { weeks: 12, projectId: null, teamId: null, groupBy: null },
      corrupt: true,
    });
    // An issue filter left behind by a type change is not delivery options.
    expect(parseStoredDeliveryOptions("THROUGHPUT", { type: "BUG" }).corrupt).toBe(true);
  });

  it("knows which types are delivery cards", () => {
    expect(["THROUGHPUT", "CYCLE_TIME", "DELIVERY_ROLLUP"].every(isDeliveryWidgetType)).toBe(true);
    expect(["STAT", "BREAKDOWN", "LIST"].some(isDeliveryWidgetType)).toBe(false);
    expect(defaultDeliveryOptions("DELIVERY_ROLLUP")).toEqual({ weeks: 12, projectId: null, teamId: null, groupBy: "PROJECT" });
  });

  // The page's defaults are written out without zod (PERF-26); they must stay
  // what the schemas fill in for an empty options object.
  it("writes out the same defaults the schemas fill in", () => {
    for (const type of ["THROUGHPUT", "CYCLE_TIME", "DELIVERY_ROLLUP"] as const) {
      expect(parseStoredDeliveryOptions(type, {})).toEqual({ options: defaultDeliveryOptions(type), corrupt: false });
    }
  });
});

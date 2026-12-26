import { describe, expect, it } from "vitest";
import {
  deliveryOptionsPayload,
  deliveryPageHref,
  deliveryQueryKey,
  deliveryQueryOf,
  toDeliveryWidgetData,
} from "@/features/dashboards/lib/delivery-widget";
import { describeDeliveryWidget } from "@/features/dashboards/lib/describe-widget";
import type { DeliveryDto } from "@/features/reports/types/delivery.types";
import type {
  DeliveryWidgetDataDto,
  DeliveryWidgetOptionsDto,
  WidgetDataDto,
} from "@/features/dashboards/types/dashboard.types";

// A delivery card is the Delivery report for its options, unchanged
// (25_dashboards BR-15, ADR-0097).

const counts = { TODO: 1, IN_PROGRESS: 2, IN_REVIEW: 0, open: 3, done: 4 };

function report(over: Partial<DeliveryDto> = {}): DeliveryDto {
  return {
    generatedAt: "2026-12-27T10:00:00.000Z",
    range: { weeks: 4, from: "2026-12-07", to: "2027-01-03" },
    filters: { projectId: null, teamId: null },
    projects: [
      { id: "p1", key: "WEB", name: "Web" },
      { id: "p2", key: "APP", name: "App" },
    ],
    teams: [{ id: "t1", name: "Mobile", parentTeamId: null }],
    weeks: [
      { start: "2026-12-21", end: "2026-12-27", partial: false, completed: 3, sampleSize: 2, meanDays: 2, medianDays: 2, p85Days: 3 },
      { start: "2026-12-28", end: "2027-01-03", partial: true, completed: 1, sampleSize: 1, meanDays: 1, medianDays: 1, p85Days: 1 },
    ],
    throughput: { total: 4, averagePerWeek: 3 },
    cycleTime: { sampleSize: 3, meanDays: 1.7, medianDays: 2, p85Days: 3, doneCount: 4 },
    byProject: [{ id: "p1", key: "WEB", name: "Web", ...counts }],
    byTeam: [{ id: "t1", kind: "TEAM", name: "Mobile", depth: 0, ...counts }],
    totals: counts,
    listScope: { counted: 2, listed: 1 },
    ...over,
  };
}

const opts = (over: Partial<DeliveryWidgetOptionsDto> = {}): DeliveryWidgetOptionsDto => ({
  weeks: 4,
  projectId: null,
  teamId: null,
  groupBy: null,
  ...over,
});

describe("options → the Delivery page's query", () => {
  it("passes weeks, and a project or team only when chosen", () => {
    expect(deliveryQueryOf(opts())).toEqual({ weeks: 4 });
    expect(deliveryQueryOf(opts({ projectId: "p1", teamId: "t1", groupBy: "TEAM" }))).toEqual({ weeks: 4, projectId: "p1", teamId: "t1" });
  });

  it("keys a question so cards asking it share one report", () => {
    expect(deliveryQueryKey({ weeks: 12 })).toBe(deliveryQueryKey(deliveryQueryOf(opts({ weeks: 12, groupBy: "TEAM" }))));
    expect(deliveryQueryKey({ weeks: 12 })).not.toBe(deliveryQueryKey({ weeks: 12, projectId: "p1" }));
  });

  it("opens the Delivery page in its own URL shape", () => {
    expect(deliveryPageHref({ weeks: 12, projectId: null, teamId: null })).toBe("/reports/delivery");
    expect(deliveryPageHref({ weeks: 4, projectId: "p1", teamId: "t1" })).toBe("/reports/delivery?weeks=4&projectId=p1&teamId=t1");
  });

  it("sends a trend without the rollup's grouping", () => {
    expect(deliveryOptionsPayload("THROUGHPUT", opts({ groupBy: "TEAM" }))).toEqual({ weeks: 4, projectId: null, teamId: null });
    expect(deliveryOptionsPayload("DELIVERY_ROLLUP", opts())).toEqual({ weeks: 4, projectId: null, teamId: null, groupBy: "PROJECT" });
  });
});

describe("the report → a card", () => {
  it("carries the report's weeks and throughput unchanged", () => {
    const r = report();
    const data = toDeliveryWidgetData("w1", "THROUGHPUT", opts(), r);
    expect(data).toEqual({
      widgetId: "w1",
      kind: "throughput",
      range: r.range,
      filters: r.filters,
      scope: { project: null, team: null },
      listScope: r.listScope,
      weeks: r.weeks,
      throughput: r.throughput,
    });
  });

  it("carries cycle time unchanged", () => {
    const r = report();
    expect(toDeliveryWidgetData("w1", "CYCLE_TIME", opts(), r)).toMatchObject({ kind: "cycleTime", weeks: r.weeks, cycleTime: r.cycleTime });
  });

  it("gives the rollup the grouping it asked for, and the same totals either way", () => {
    const r = report();
    expect(toDeliveryWidgetData("w1", "DELIVERY_ROLLUP", opts({ groupBy: "PROJECT" }), r)).toMatchObject({
      kind: "rollup",
      groupBy: "PROJECT",
      rows: r.byProject,
      totals: r.totals,
    });
    expect(toDeliveryWidgetData("w1", "DELIVERY_ROLLUP", opts({ groupBy: "TEAM" }), r)).toMatchObject({
      kind: "rollup",
      groupBy: "TEAM",
      rows: r.byTeam,
      totals: r.totals,
    });
  });

  it("names the project and team it was narrowed to", () => {
    const r = report({ filters: { projectId: "p2", teamId: "t1" } });
    expect(toDeliveryWidgetData("w1", "THROUGHPUT", opts({ projectId: "p2", teamId: "t1" }), r)).toMatchObject({
      scope: { project: { key: "APP", name: "App" }, team: "Mobile" },
    });
  });

  it("is unavailable, never the whole organization, when its project or team is gone", () => {
    // The report drops an id that isn't an active project or a live team.
    const r = report({ filters: { projectId: null, teamId: null } });
    expect(toDeliveryWidgetData("w1", "THROUGHPUT", opts({ projectId: "archived" }), r)).toMatchObject({ kind: "unavailable" });
    expect(toDeliveryWidgetData("w1", "DELIVERY_ROLLUP", opts({ teamId: "deleted", groupBy: "TEAM" }), r)).toMatchObject({
      kind: "unavailable",
    });
  });
});

function delivered(...args: Parameters<typeof toDeliveryWidgetData>): DeliveryWidgetDataDto {
  const data: WidgetDataDto = toDeliveryWidgetData(...args);
  if (data.kind !== "throughput" && data.kind !== "cycleTime" && data.kind !== "rollup") throw new Error(`got ${data.kind}`);
  return data;
}

describe("a delivery card's footer", () => {
  it("says what it draws, over which weeks, and that it counts every active project", () => {
    const r = report();
    expect(describeDeliveryWidget(delivered("w", "THROUGHPUT", opts(), r))).toBe(
      "finished per week · last 4 weeks · all 2 active projects",
    );
    expect(describeDeliveryWidget(delivered("w", "DELIVERY_ROLLUP", opts({ groupBy: "TEAM" }), r))).toBe(
      "open by status · done in range · by team · last 4 weeks · all 2 active projects",
    );
    const narrowed = report({ filters: { projectId: "p1", teamId: "t1" }, listScope: { counted: 1, listed: 1 } });
    expect(
      describeDeliveryWidget(delivered("w", "CYCLE_TIME", opts({ projectId: "p1", teamId: "t1" }), narrowed)),
    ).toBe("median and 85th percentile by week finished · last 4 weeks · WEB · team Mobile");
  });
});

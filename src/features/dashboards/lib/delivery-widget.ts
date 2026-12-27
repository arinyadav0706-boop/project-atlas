import { DEFAULT_DELIVERY_RANGE } from "@/features/reports/lib/delivery";
import type { DeliveryQuery } from "@/features/reports/validation/delivery.schemas";
import type { DeliveryDto } from "@/features/reports/types/delivery.types";
import {
  DELIVERY_WIDGET_TYPES,
  type DeliveryWidgetOptionsDto,
  type DeliveryWidgetTypeDto,
  type WidgetDataDto,
  type WidgetTypeDto,
} from "@/features/dashboards/types/dashboard.types";

// Delivery cards (25_dashboards BR-15, ADR-0097). A card is the Delivery page
// asked with the card's options: these turn options into the page's query and
// the page's answer into the card's payload, without touching a number.

export function isDeliveryWidgetType(type: WidgetTypeDto | string): type is DeliveryWidgetTypeDto {
  return (DELIVERY_WIDGET_TYPES as readonly string[]).includes(type);
}

/**
 * A delivery type's defaults, as a fresh card in the dialog starts. The same
 * values as the schemas' `.default()`s (a test holds them equal), written out
 * so the page needn't load zod for them (PERF-26).
 */
export function defaultDeliveryOptions(type: DeliveryWidgetTypeDto): DeliveryWidgetOptionsDto {
  return {
    weeks: DEFAULT_DELIVERY_RANGE,
    projectId: null,
    teamId: null,
    groupBy: type === "DELIVERY_ROLLUP" ? "PROJECT" : null,
  };
}

/** The Delivery page's query for a card's options. */
export function deliveryQueryOf(options: DeliveryWidgetOptionsDto): DeliveryQuery {
  return {
    weeks: options.weeks,
    ...(options.projectId ? { projectId: options.projectId } : {}),
    ...(options.teamId ? { teamId: options.teamId } : {}),
  };
}

/** The Delivery page under a card's options, in the page's own URL shape. */
export function deliveryPageHref(options: { weeks: number; projectId: string | null; teamId: string | null }): string {
  const q = new URLSearchParams();
  if (options.weeks !== DEFAULT_DELIVERY_RANGE) q.set("weeks", String(options.weeks));
  if (options.projectId) q.set("projectId", options.projectId);
  if (options.teamId) q.set("teamId", options.teamId);
  const text = q.toString();
  return text ? `/reports/delivery?${text}` : "/reports/delivery";
}

/**
 * A card's options as the API takes them: the strict per-type shape, so a
 * trend never sends the rollup's `groupBy` (ADR-0097).
 */
export function deliveryOptionsPayload(
  type: DeliveryWidgetTypeDto,
  options: DeliveryWidgetOptionsDto,
): { weeks: number; projectId: string | null; teamId: string | null; groupBy?: "PROJECT" | "TEAM" } {
  const { groupBy, ...trend } = options;
  return type === "DELIVERY_ROLLUP" ? { ...trend, groupBy: groupBy ?? "PROJECT" } : trend;
}

/** Cards asking the same question share one report per dashboard load. */
export function deliveryQueryKey(query: DeliveryQuery): string {
  return `${query.weeks}|${query.projectId ?? ""}|${query.teamId ?? ""}`;
}

/**
 * One card's data from the Delivery report for its options.
 *
 * The report drops a filter that is no longer an active project or a live
 * team ("filters are lenses"). On the page that is a link gone stale; on a
 * card it would silently widen "Mobile's throughput" to the whole
 * organization, so the card says it is unavailable instead (BR-5's posture).
 */
export function toDeliveryWidgetData(
  widgetId: string,
  type: DeliveryWidgetTypeDto,
  options: DeliveryWidgetOptionsDto,
  report: DeliveryDto,
): WidgetDataDto {
  if (options.projectId && report.filters.projectId !== options.projectId) {
    return { widgetId, kind: "unavailable", reason: "This card's project was archived or deleted. Edit the card to pick another." };
  }
  if (options.teamId && report.filters.teamId !== options.teamId) {
    return { widgetId, kind: "unavailable", reason: "This card's team was deleted. Edit the card to pick another." };
  }
  const project = report.filters.projectId ? report.projects.find((p) => p.id === report.filters.projectId) : undefined;
  const team = report.filters.teamId ? report.teams.find((t) => t.id === report.filters.teamId) : undefined;
  const base = {
    widgetId,
    range: report.range,
    filters: report.filters,
    scope: { project: project ? { key: project.key, name: project.name } : null, team: team?.name ?? null },
    projectsCounted: report.filters.projectId ? 1 : report.projects.length,
  };
  switch (type) {
    case "THROUGHPUT":
      return { ...base, kind: "throughput", weeks: report.weeks, throughput: report.throughput };
    case "CYCLE_TIME":
      return { ...base, kind: "cycleTime", weeks: report.weeks, cycleTime: report.cycleTime };
    case "DELIVERY_ROLLUP":
      return options.groupBy === "TEAM"
        ? { ...base, kind: "rollup", groupBy: "TEAM", rows: report.byTeam, totals: report.totals }
        : { ...base, kind: "rollup", groupBy: "PROJECT", rows: report.byProject, totals: report.totals };
  }
}

import { z } from "zod";
import { issueFilterSchema } from "@/features/issues/validation/issue-filter.schemas";
import { ISSUE_SORTS } from "@/features/issues/types/issue-sort.types";
import { DEFAULT_DELIVERY_RANGE, DELIVERY_RANGES } from "@/features/reports/lib/delivery";
import type {
  DeliveryWidgetOptionsDto,
  DeliveryWidgetTypeDto,
  WidgetTypeDto,
} from "@/features/dashboards/types/dashboard.types";

// One schema per action, shared client/server (Coding Standards §3).
// Constraints from docs/02_Modules/25_dashboards.md §7.

export const MAX_DASHBOARD_NAME = 80;
export const MAX_WIDGET_TITLE = 60;
/** Beyond this it is a report, not a dashboard, and the batched load stops
 *  being one cheap request (BR-7). */
export const MAX_WIDGETS = 12;
/** A 200-person org must not render 200 bars (BR-10). */
export const MAX_BREAKDOWN_SLICES = 12;
export const LIST_WIDGET_ROWS = 10;

export const dashboardVisibility = z.enum(["PRIVATE", "SHARED"]);
export const ISSUE_WIDGET_TYPES = ["STAT", "BREAKDOWN", "LIST"] as const;
export const DELIVERY_WIDGET_TYPES = ["THROUGHPUT", "CYCLE_TIME", "DELIVERY_ROLLUP"] as const;
export const widgetType = z.enum([...ISSUE_WIDGET_TYPES, ...DELIVERY_WIDGET_TYPES]);
export const widgetWidth = z.enum(["SMALL", "MEDIUM", "LARGE"]);
export const breakdownBy = z.enum(["STATUS", "PRIORITY", "TYPE", "ASSIGNEE"]);

export const createDashboardSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(MAX_DASHBOARD_NAME),
  visibility: dashboardVisibility.default("PRIVATE"),
});

export const updateDashboardSchema = z
  .object({
    name: z.string().trim().min(1).max(MAX_DASHBOARD_NAME).optional(),
    visibility: dashboardVisibility.optional(),
  })
  .strict();

// ── Delivery cards (BR-15, ADR-0097) ─────────────────────────────────────
// Their options are the Delivery page's filters (11_reports BR-10), stored in
// the widget's `filter` JSON. Strict: a key the type doesn't define is a 422,
// never a setting silently dropped — a rollup's `groupBy` on a trend, or an
// issue filter on a delivery card, is a client that has the wrong idea.

const optionId = z.string().trim().min(1).max(64).nullable().default(null);
const weeksOption = z.literal(DELIVERY_RANGES).default(DEFAULT_DELIVERY_RANGE);

export const deliveryTrendOptionsSchema = z.strictObject({
  weeks: weeksOption,
  projectId: optionId,
  teamId: optionId,
});

export const deliveryRollupOptionsSchema = z.strictObject({
  weeks: weeksOption,
  projectId: optionId,
  teamId: optionId,
  groupBy: z.enum(["PROJECT", "TEAM"]).default("PROJECT"),
});

const DELIVERY_OPTIONS = {
  THROUGHPUT: deliveryTrendOptionsSchema,
  CYCLE_TIME: deliveryTrendOptionsSchema,
  DELIVERY_ROLLUP: deliveryRollupOptionsSchema,
} as const;

export function isDeliveryWidgetType(type: WidgetTypeDto | string): type is DeliveryWidgetTypeDto {
  return (DELIVERY_WIDGET_TYPES as readonly string[]).includes(type);
}

/** One shape for every delivery type: `groupBy` is null on the trends. */
export function toDeliveryOptions(
  options: z.infer<typeof deliveryTrendOptionsSchema> | z.infer<typeof deliveryRollupOptionsSchema>,
): DeliveryWidgetOptionsDto {
  return {
    weeks: options.weeks,
    projectId: options.projectId,
    teamId: options.teamId,
    groupBy: "groupBy" in options ? options.groupBy : null,
  };
}

/** A delivery type's defaults, as a fresh card in the dialog starts. */
export function defaultDeliveryOptions(type: DeliveryWidgetTypeDto): DeliveryWidgetOptionsDto {
  return toDeliveryOptions(DELIVERY_OPTIONS[type].parse({}));
}

/**
 * The stored options, re-validated on read like an issue filter (BR-12): a
 * row that no longer parses opens on the defaults and says so, rather than
 * breaking the dashboard.
 */
export function parseStoredDeliveryOptions(
  type: DeliveryWidgetTypeDto,
  stored: unknown,
): { options: DeliveryWidgetOptionsDto; corrupt: boolean } {
  const parsed = DELIVERY_OPTIONS[type].safeParse(stored ?? {});
  return parsed.success
    ? { options: toDeliveryOptions(parsed.data), corrupt: false }
    : { options: defaultDeliveryOptions(type), corrupt: true };
}

const widgetBase = {
  /** Present when editing an existing widget; absent means create. */
  id: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1, "Title is required").max(MAX_WIDGET_TITLE),
  width: widgetWidth.default("SMALL"),
};

const issueWidgetSchema = z.object({
  ...widgetBase,
  type: z.enum(ISSUE_WIDGET_TYPES),
  filter: issueFilterSchema.default({}),
  savedViewId: z.string().trim().min(1).nullable().optional(),
  breakdownBy: breakdownBy.nullable().optional(),
  // Accepted on any card and kept only where it means something — a LIST
  // with its own filter (BR-13). The service drops it elsewhere, as it drops
  // a filter beside a saved view.
  sort: z.enum(ISSUE_SORTS).nullable().optional(),
  options: z.null().optional(),
});

/** The issue-card fields a delivery card may send only empty (the dialog sends them all). */
const noIssueFields = {
  filter: z.strictObject({}).optional(),
  savedViewId: z.null().optional(),
  breakdownBy: z.null().optional(),
  sort: z.null().optional(),
};

export const widgetSchema = z
  .discriminatedUnion("type", [
    issueWidgetSchema,
    z.object({ ...widgetBase, ...noIssueFields, type: z.literal("THROUGHPUT"), options: deliveryTrendOptionsSchema }),
    z.object({ ...widgetBase, ...noIssueFields, type: z.literal("CYCLE_TIME"), options: deliveryTrendOptionsSchema }),
    z.object({ ...widgetBase, ...noIssueFields, type: z.literal("DELIVERY_ROLLUP"), options: deliveryRollupOptionsSchema }),
  ])
  // A BREAKDOWN with no dimension has nothing to group by; a STAT with one is
  // carrying a setting that does nothing. Both are rejected rather than
  // silently normalised, so a bad client learns instead of guessing.
  .refine((w) => (w.type === "BREAKDOWN" ? Boolean(w.breakdownBy) : !w.breakdownBy), {
    message: "Choose what to group by (breakdown widgets only).",
    path: ["breakdownBy"],
  });

export const setWidgetsSchema = z.object({
  // The array's order IS the display order, so there is no separate reorder
  // call that could disagree with it.
  widgets: z.array(widgetSchema).max(MAX_WIDGETS, `A dashboard can hold at most ${MAX_WIDGETS} widgets.`),
});

export type CreateDashboardInput = z.infer<typeof createDashboardSchema>;
export type UpdateDashboardInput = z.infer<typeof updateDashboardSchema>;
export type WidgetInput = z.infer<typeof widgetSchema>;
export type SetWidgetsInput = z.infer<typeof setWidgetsSchema>;

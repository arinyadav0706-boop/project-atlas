import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { IssueSortDto } from "@/features/issues/types/issue-sort.types";
import type { CrossProjectIssueDto } from "@/features/saved-views/types/saved-view.types";
import type { DeliveryRange, WeekDelivery } from "@/features/reports/lib/delivery";
import type {
  DeliveryDto,
  DeliveryProjectRowDto,
  DeliveryTeamRowDto,
} from "@/features/reports/types/delivery.types";

// DTOs for dashboards (ADR-0044, docs/02_Modules/25_dashboards.md).

// Constraints from docs/02_Modules/25_dashboards.md §7. Here rather than in
// the schemas so the page reads them without loading zod (PERF-26).
export const MAX_DASHBOARD_NAME = 80;
export const MAX_WIDGET_TITLE = 60;
/** Beyond this it is a report, not a dashboard, and the batched load stops
 *  being one cheap request (BR-7). */
export const MAX_WIDGETS = 12;
/** A 200-person org must not render 200 bars (BR-10). */
export const MAX_BREAKDOWN_SLICES = 12;
export const LIST_WIDGET_ROWS = 10;
export const ISSUE_WIDGET_TYPES = ["STAT", "BREAKDOWN", "LIST"] as const;
export const DELIVERY_WIDGET_TYPES = ["THROUGHPUT", "CYCLE_TIME", "DELIVERY_ROLLUP"] as const;

export type DashboardVisibilityDto = "PRIVATE" | "SHARED";
/** Cards over the issue query, scoped to the viewer's projects (BR-3). */
export type IssueWidgetTypeDto = "STAT" | "BREAKDOWN" | "LIST";
/** Cards over the Delivery report, every active project (BR-15, ADR-0097). */
export type DeliveryWidgetTypeDto = "THROUGHPUT" | "CYCLE_TIME" | "DELIVERY_ROLLUP";
export type WidgetTypeDto = IssueWidgetTypeDto | DeliveryWidgetTypeDto;
export type DeliveryGroupByDto = "PROJECT" | "TEAM";

/**
 * A delivery card's options, stored in the widget's `filter` JSON (ADR-0097).
 * The Delivery page's own filters, so a card is that page in one shape.
 * `groupBy` is the rollup's only; null on the two trends.
 */
export interface DeliveryWidgetOptionsDto {
  weeks: DeliveryRange;
  projectId: string | null;
  teamId: string | null;
  groupBy: DeliveryGroupByDto | null;
}
export type WidgetWidthDto = "SMALL" | "MEDIUM" | "LARGE";
export type BreakdownByDto = "STATUS" | "PRIORITY" | "TYPE" | "ASSIGNEE";

export interface DashboardWidgetDto {
  id: string;
  title: string;
  type: WidgetTypeDto;
  width: WidgetWidthDto;
  position: number;
  filter: IssueFilter;
  savedViewId: string | null;
  /** Resolved for display, so a widget can name its source without a lookup. */
  savedViewName: string | null;
  breakdownBy: BreakdownByDto | null;
  /** A LIST card's own order (BR-13); null is "recently updated". Always null
   *  on a saved-view card, which follows the view's sort. */
  sort: IssueSortDto | null;
  /** A delivery card's options (BR-15); null on the issue cards, whose
   *  `filter` is always `{}` for a delivery card. */
  options: DeliveryWidgetOptionsDto | null;
  /** The stored filter (or delivery options) failed validation and was
   *  replaced (BR-12). */
  filterCorrupt: boolean;
}

export interface DashboardOwnerDto {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface DashboardDto {
  id: string;
  name: string;
  visibility: DashboardVisibilityDto;
  owner: DashboardOwnerDto;
  canEdit: boolean;
  widgets: DashboardWidgetDto[];
}

/** Rail entry — no widgets, so listing is one cheap query. */
export interface DashboardSummaryDto {
  id: string;
  name: string;
  visibility: DashboardVisibilityDto;
  owner: DashboardOwnerDto;
  canEdit: boolean;
  widgetCount: number;
}

export interface BreakdownSliceDto {
  key: string;
  label: string;
  count: number;
  /** By assignee only: the person's photo, beside their bar (ADR-0072 §3). */
  avatarUrl?: string | null;
}

/**
 * One widget's computed data.
 *
 * `unavailable` covers a widget whose saved view the viewer cannot see (BR-5):
 * it renders as unavailable rather than falling back to unfiltered, because
 * "everything" is a WIDER set than was intended and showing it silently would
 * be the wrong kind of failure.
 *
 * Every computed kind carries the `filter` it was computed from, so a link to
 * "these issues" cannot disagree with the number beside it (BR-4).
 */
export type WidgetDataDto =
  | { widgetId: string; kind: "stat"; count: number; projectsInScope: number; filter: IssueFilter }
  | {
      widgetId: string;
      kind: "breakdown";
      slices: BreakdownSliceDto[];
      total: number;
      projectsInScope: number;
      filter: IssueFilter;
    }
  | {
      widgetId: string;
      kind: "list";
      items: CrossProjectIssueDto[];
      total: number;
      projectsInScope: number;
      filter: IssueFilter;
    }
  | DeliveryWidgetDataDto
  | { widgetId: string; kind: "unavailable"; reason: string };

/**
 * What every delivery card carries: the Delivery report's own range and
 * filters, so the card links exactly as the page does
 * (`deliveryIssuesHref(filters, …)`, every active project, ADR-0098) and says
 * what it counted.
 */
interface DeliveryWidgetBase {
  widgetId: string;
  range: DeliveryDto["range"];
  filters: DeliveryDto["filters"];
  /** The filters as names, for the footer: the project's key and name, the team's name. */
  scope: { project: { key: string; name: string } | null; team: string | null };
  /** Active projects counted: 1 with a project filter, else every active one. */
  projectsCounted: number;
}

/**
 * A delivery card's data: the Delivery report's own figures for the card's
 * options, unchanged (BR-15). `weeks` is the report's `weeks` array.
 */
export type DeliveryWidgetDataDto =
  | (DeliveryWidgetBase & { kind: "throughput"; weeks: WeekDelivery[]; throughput: DeliveryDto["throughput"] })
  | (DeliveryWidgetBase & { kind: "cycleTime"; weeks: WeekDelivery[]; cycleTime: DeliveryDto["cycleTime"] })
  | (DeliveryWidgetBase & {
      kind: "rollup";
      groupBy: "PROJECT";
      rows: DeliveryProjectRowDto[];
      totals: DeliveryDto["totals"];
    })
  | (DeliveryWidgetBase & {
      kind: "rollup";
      groupBy: "TEAM";
      rows: DeliveryTeamRowDto[];
      totals: DeliveryDto["totals"];
    });

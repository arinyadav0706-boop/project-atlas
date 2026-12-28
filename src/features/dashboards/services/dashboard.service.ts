import type { Actor } from "@/shared/types/actor";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/shared/lib/errors";
import { isOverdue } from "@/shared/lib/day";
import { dayFromIso } from "@/shared/lib/org-day";
import { withOrgToday } from "@/shared/lib/org-day.server";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { parseStoredFilter } from "@/features/saved-views/validation/saved-view.schemas";
import { SavedViewRepository } from "@/features/saved-views/repositories/saved-view.repository";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { DeliveryService } from "@/features/reports/services/delivery.service";
import type { DeliveryDto } from "@/features/reports/types/delivery.types";
import { DashboardRepository } from "@/features/dashboards/repositories/dashboard.repository";
import {
  LIST_WIDGET_ROWS,
  MAX_BREAKDOWN_SLICES,
  MAX_WIDGETS,
  defaultDeliveryOptions,
  isDeliveryWidgetType,
  parseStoredDeliveryOptions,
} from "@/features/dashboards/validation/dashboard.schemas";
import {
  deliveryQueryKey,
  deliveryQueryOf,
  toDeliveryWidgetData,
} from "@/features/dashboards/lib/delivery-widget";
import type {
  CreateDashboardInput,
  SetWidgetsInput,
  UpdateDashboardInput,
} from "@/features/dashboards/validation/dashboard.schemas";
import type {
  BreakdownByDto,
  BreakdownSliceDto,
  DashboardDto,
  DashboardSummaryDto,
  DashboardWidgetDto,
  WidgetDataDto,
} from "@/features/dashboards/types/dashboard.types";
import {
  DEFAULT_SORT,
  type CrossProjectIssueDto,
} from "@/features/saved-views/types/saved-view.types";
import type { IssueSortDto } from "@/features/issues/types/issue-sort.types";

// Business rules: docs/02_Modules/25_dashboards.md (ADR-0044). No admin
// capability gates any of this — dashboards are everyone's (§1). The security
// boundary is the project scope, resolved per VIEWER, exactly as in ADR-0040 —
// except the delivery cards (BR-15, ADR-0097), which read every active project
// for everyone, through DeliveryService, as the Delivery page does, and a card
// whose filter carries `scope=all` (ADR-0098), which reads every active project
// as the list it opens does (FILT-21).

type DashboardRow = NonNullable<Awaited<ReturnType<typeof DashboardRepository.findById>>>;
type WidgetRow = DashboardRow["widgets"][number];

const STATUS_LABEL: Record<string, string> = {
  TODO: "To do",
  IN_PROGRESS: "In progress",
  IN_REVIEW: "In review",
  DONE: "Done",
};

const TITLE_CASE: Record<string, string> = {
  HIGHEST: "Highest",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
  LOWEST: "Lowest",
  EPIC: "Epic",
  STORY: "Story",
  TASK: "Task",
  BUG: "Bug",
  // Read as a word like the others, never the enum (audit A-13).
  SUBTASK: "Subtask",
};

function toWidgetDto(row: WidgetRow): DashboardWidgetDto {
  if (isDeliveryWidgetType(row.type)) {
    // The `filter` column holds this card's delivery options (ADR-0097).
    const { options, corrupt } = parseStoredDeliveryOptions(row.type, row.filter);
    return {
      id: row.id,
      title: row.title,
      type: row.type,
      width: row.width,
      position: row.position,
      filter: {},
      savedViewId: null,
      savedViewName: null,
      breakdownBy: null,
      sort: null,
      options,
      filterCorrupt: corrupt,
    };
  }
  const { filter, corrupt } = parseStoredFilter(row.filter);
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    width: row.width,
    position: row.position,
    filter,
    savedViewId: row.savedViewId,
    savedViewName: row.savedView?.name ?? null,
    breakdownBy: row.breakdownBy,
    sort: row.sort,
    options: null,
    filterCorrupt: corrupt,
  };
}

function toDashboardDto(row: DashboardRow, actor: Actor): DashboardDto {
  return {
    id: row.id,
    name: row.name,
    visibility: row.visibility,
    owner: row.owner,
    canEdit: row.ownerId === actor.userId || actor.orgRole === "ADMIN",
    widgets: row.widgets.map(toWidgetDto),
  };
}

export const DashboardService = {
  async list(actor: Actor): Promise<DashboardSummaryDto[]> {
    const rows = await DashboardRepository.list(actor.organizationId, actor.userId);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      visibility: row.visibility,
      owner: row.owner,
      canEdit: row.ownerId === actor.userId || actor.orgRole === "ADMIN",
      widgetCount: row._count.widgets,
    }));
  },

  async get(actor: Actor, id: string): Promise<DashboardDto> {
    const row = await DashboardRepository.findById(id, actor.organizationId);
    // Someone else's private dashboard is indistinguishable from one that does
    // not exist — a 403 would confirm it is real.
    if (!row || (row.visibility === "PRIVATE" && row.ownerId !== actor.userId)) {
      throw new NotFoundError("Dashboard not found.");
    }
    return toDashboardDto(row, actor);
  },

  async create(actor: Actor, input: CreateDashboardInput): Promise<DashboardDto> {
    try {
      const row = await DashboardRepository.create({
        organizationId: actor.organizationId,
        ownerId: actor.userId,
        name: input.name,
        visibility: input.visibility,
        actorId: actor.userId,
      });
      return toDashboardDto(row, actor);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError("You already have a dashboard with that name.");
      }
      throw error;
    }
  },

  async update(actor: Actor, id: string, input: UpdateDashboardInput): Promise<DashboardDto> {
    await this.assertCanEdit(actor, id);
    try {
      const row = await DashboardRepository.update(id, { ...input, actorId: actor.userId });
      return toDashboardDto(row, actor);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError("You already have a dashboard with that name.");
      }
      throw error;
    }
  },

  async remove(actor: Actor, id: string): Promise<void> {
    await this.assertCanEdit(actor, id);
    await DashboardRepository.softDelete(id, actor.userId);
  },

  async setWidgets(actor: Actor, id: string, input: SetWidgetsInput): Promise<DashboardDto> {
    const current = await this.assertCanEdit(actor, id);
    if (input.widgets.length > MAX_WIDGETS) {
      throw new ConflictError(`A dashboard can hold at most ${MAX_WIDGETS} widgets.`);
    }
    await this.assertDeliveryOptions(actor, input, current);
    await DashboardRepository.setWidgets(
      id,
      input.widgets.map((w) =>
        w.type === "THROUGHPUT" || w.type === "CYCLE_TIME" || w.type === "DELIVERY_ROLLUP"
          ? {
              id: w.id,
              title: w.title,
              type: w.type,
              width: w.width,
              // A delivery card's options live in the `filter` column
              // (ADR-0097), stored as parsed so a read round-trips.
              filter: w.options,
              savedViewId: null,
              breakdownBy: null,
              sort: null,
            }
          : {
        // Kept so an edit or a reorder updates the row instead of replacing
        // it; the repository ignores any id this dashboard does not own.
        id: w.id,
        title: w.title,
        type: w.type,
        width: w.width,
        // A widget carries one source or the other (BR-4). When it points at a
        // view the inline filter is dead weight, so it is not stored.
        filter: w.savedViewId ? {} : w.filter,
        savedViewId: w.savedViewId ?? null,
        breakdownBy: w.breakdownBy ?? null,
        // Only a list with its own filter has an order of its own (BR-13); a
        // saved-view list follows the view, so storing one would be a second
        // answer to "which ten".
        sort: w.type === "LIST" && !w.savedViewId ? (w.sort ?? null) : null,
            },
      ),
    );
    return this.get(actor, id);
  },

  /**
   * A delivery card's project and team must be an active project and a live
   * team of this organization when it is set (422 otherwise): the Delivery
   * report ignores an unknown id, which on a card would read as "every
   * project" (BR-16).
   *
   * Only what this save changes is checked. A card already pointing at a
   * project archived since stays as it is (it renders unavailable, BR-17), so
   * reordering or editing the cards beside it is never blocked by it.
   */
  async assertDeliveryOptions(actor: Actor, input: SetWidgetsInput, current: DashboardRow): Promise<void> {
    const stored = new Map(
      current.widgets.flatMap((w) =>
        isDeliveryWidgetType(w.type) ? [[w.id, parseStoredDeliveryOptions(w.type, w.filter).options] as const] : [],
      ),
    );
    const options = input.widgets.flatMap((w) => {
      if (!isDeliveryWidgetType(w.type) || !w.options) return [];
      const before = w.id ? stored.get(w.id) : undefined;
      return [
        {
          projectId: w.options.projectId && w.options.projectId !== before?.projectId ? w.options.projectId : null,
          teamId: w.options.teamId && w.options.teamId !== before?.teamId ? w.options.teamId : null,
        },
      ];
    });
    if (!options.some((o) => o.projectId || o.teamId)) return;
    const { projects, teams } = await DeliveryService.choices(actor);
    const projectIds = new Set(projects.map((p) => p.id));
    const teamIds = new Set(teams.map((t) => t.id));
    for (const o of options) {
      if (o.projectId && !projectIds.has(o.projectId)) {
        throw new ValidationError("A delivery card's project must be an active project in your organization.");
      }
      if (o.teamId && !teamIds.has(o.teamId)) {
        throw new ValidationError("A delivery card's team must be a team in your organization.");
      }
    }
  },

  /**
   * Every widget's data, in ONE request (ADR-0044 §5).
   *
   * The viewer's project scope is resolved once and reused across all widgets —
   * that membership read is the expensive part, and twelve widgets fetching
   * independently would repeat it twelve times.
   */
  async data(actor: Actor, id: string, now: Date = new Date()): Promise<WidgetDataDto[]> {
    const dashboard = await this.get(actor, id);
    if (dashboard.widgets.length === 0) return [];

    const issueCards = dashboard.widgets.some((w) => !isDeliveryWidgetType(w.type));
    // Resolved ONCE. Everything below narrows within it and can never widen it.
    const visibleProjects = issueCards ? await this.visibleProjectIds(actor) : [];
    // `scope=all` (ADR-0098) reads every active project, as the list it opens
    // does (FILT-21); read at most once, and only when some card asks for it.
    let everyActive: Promise<string[]> | null = null;
    const readable = (filter: IssueFilter): Promise<string[]> =>
      filter.scope === "all"
        ? (everyActive ??= SavedViewRepository.allProjectIds(actor.organizationId).then((rows) => rows.map((p) => p.id)))
        : Promise.resolve(visibleProjects);
    // Saved views the viewer may actually see — a widget pointing at someone
    // else's private view must not silently fall back to unfiltered (BR-5).
    const views = issueCards ? await SavedViewRepository.listViews(actor.organizationId, actor.userId) : [];
    const viewById = new Map(views.map((v) => [v.id, v]));
    // One Delivery report per distinct question, all at the same instant, so
    // a throughput card and a cycle-time card over the same weeks are one read.
    const reports = new Map<string, Promise<DeliveryDto>>();

    const results: WidgetDataDto[] = [];
    for (const widget of dashboard.widgets) {
      if (isDeliveryWidgetType(widget.type)) {
        const options = widget.options ?? defaultDeliveryOptions(widget.type);
        const query = deliveryQueryOf(options);
        const key = deliveryQueryKey(query);
        if (!reports.has(key)) reports.set(key, DeliveryService.get(actor, query, now));
        results.push(toDeliveryWidgetData(widget.id, widget.type, options, await reports.get(key)!));
        continue;
      }
      results.push(await this.widgetData(actor, widget, readable, viewById));
    }
    return results;
  },

  async widgetData(
    actor: Actor,
    widget: DashboardWidgetDto,
    /** The projects a filter reads before narrowing: the viewer's, or every active one for `scope=all`. */
    readable: (filter: IssueFilter) => Promise<string[]>,
    viewById: Map<string, { filter: unknown; sort: IssueSortDto }>,
  ): Promise<WidgetDataDto> {
    let filter: IssueFilter = widget.filter;
    let sort: IssueSortDto = widget.sort ?? DEFAULT_SORT;

    if (widget.savedViewId) {
      const view = viewById.get(widget.savedViewId);
      if (!view) {
        // Deleted, or private to somebody else. Unfiltered would be a WIDER
        // set than intended, so the widget says so instead.
        return {
          widgetId: widget.id,
          kind: "unavailable",
          reason: "This widget's saved view is no longer available to you.",
        };
      }
      // Read live, so editing the view updates the widget (BR-4).
      filter = parseStoredFilter(view.filter).filter;
      sort = view.sort;
    }

    // The scope the card's link opens with (ADR-0098, FILT-21), so the number
    // and the list agree. The widget's own projectIds narrow that set; they
    // never widen it.
    const scoped = await readable(filter);
    const projectIds = filter.projectIds?.length
      ? scoped.filter((p) => new Set(filter.projectIds).has(p))
      : scoped;

    if (projectIds.length === 0) {
      return widget.type === "BREAKDOWN"
        ? { widgetId: widget.id, kind: "breakdown", slices: [], total: 0, projectsInScope: 0, filter }
        : widget.type === "LIST"
          ? { widgetId: widget.id, kind: "list", items: [], total: 0, projectsInScope: 0, filter }
          : { widgetId: widget.id, kind: "stat", count: 0, projectsInScope: 0, filter };
    }

    const predicates = await CustomFieldService.resolvePredicates(actor, filter.customFields);
    // "Overdue" and "this week" on the organization's clock (ADR-0095); the
    // widget echoes the filter as stored.
    const dated = await withOrgToday(actor.organizationId, filter);

    if (widget.type === "STAT") {
      const count = await DashboardRepository.countIssues(projectIds, dated, predicates);
      return { widgetId: widget.id, kind: "stat", count, projectsInScope: projectIds.length, filter };
    }

    if (widget.type === "LIST") {
      const [rows, total] = await Promise.all([
        DashboardRepository.listIssues(projectIds, dated, predicates, LIST_WIDGET_ROWS, sort),
        DashboardRepository.countIssues(projectIds, dated, predicates),
      ]);
      const now = dayFromIso(dated.today);
      return {
        widgetId: widget.id,
        kind: "list",
        items: rows.map((r) => toIssueDto(r, now)),
        total,
        projectsInScope: projectIds.length,
        filter,
      };
    }

    const by = (widget.breakdownBy ?? "STATUS") as BreakdownByDto;
    const groups = await DashboardRepository.groupIssues(projectIds, dated, predicates, by);
    const slices = await this.labelSlices(groups, by);
    return {
      widgetId: widget.id,
      kind: "breakdown",
      slices,
      total: slices.reduce((sum, s) => sum + s.count, 0),
      projectsInScope: projectIds.length,
      filter,
    };
  },

  /**
   * Turn raw group rows into labelled slices, capped (BR-10).
   *
   * A 200-person org would otherwise render 200 assignee bars. The remainder is
   * collapsed into "Other" rather than dropped, so the slices still sum to the
   * total and the chart does not quietly lie about how much it is showing.
   */
  async labelSlices(
    groups: Array<Record<string, unknown> & { _count: { _all: number } }>,
    by: BreakdownByDto,
  ): Promise<BreakdownSliceDto[]> {
    const column = by === "ASSIGNEE" ? "assigneeId" : by.toLowerCase();
    const raw = groups
      .map((g) => ({ key: (g[column] as string | null) ?? "", count: g._count._all }))
      .sort((a, b) => b.count - a.count);

    let people = new Map<string, { name: string; avatarUrl: string | null }>();
    if (by === "ASSIGNEE") {
      const ids = raw.map((r) => r.key).filter(Boolean);
      const users = ids.length ? await DashboardRepository.usersByIds(ids) : [];
      people = new Map(users.map((u) => [u.id, u]));
    }

    const label = (key: string): string => {
      if (key === "") return by === "ASSIGNEE" ? "Unassigned" : "None";
      if (by === "STATUS") return STATUS_LABEL[key] ?? key;
      if (by === "ASSIGNEE") return people.get(key)?.name ?? "Unknown";
      return TITLE_CASE[key] ?? key;
    };

    const shown: BreakdownSliceDto[] = raw.slice(0, MAX_BREAKDOWN_SLICES).map((r) => ({
      key: r.key || "__none__",
      label: label(r.key),
      count: r.count,
      ...(by === "ASSIGNEE" ? { avatarUrl: people.get(r.key)?.avatarUrl ?? null } : {}),
    }));
    const rest = raw.slice(MAX_BREAKDOWN_SLICES);
    if (rest.length > 0) {
      shown.push({
        key: "__other__",
        label: `Other (${rest.length})`,
        count: rest.reduce((sum, r) => sum + r.count, 0),
      });
    }
    return shown;
  },

  /** The viewer's projects — the same rule as ADR-0040 §1. */
  async visibleProjectIds(actor: Actor): Promise<string[]> {
    if (actor.orgRole === "ADMIN") {
      return (await SavedViewRepository.allProjectIds(actor.organizationId)).map((p) => p.id);
    }
    return (
      await SavedViewRepository.memberProjectIds(actor.organizationId, actor.userId)
    ).map((m) => m.projectId);
  },

  /** Owner or org admin (BR-2). Sharing never confers write. */
  async assertCanEdit(actor: Actor, id: string): Promise<DashboardRow> {
    const row = await DashboardRepository.findById(id, actor.organizationId);
    if (!row || (row.visibility === "PRIVATE" && row.ownerId !== actor.userId)) {
      throw new NotFoundError("Dashboard not found.");
    }
    if (row.ownerId !== actor.userId && actor.orgRole !== "ADMIN") {
      throw new ForbiddenError("Only the owner can change this dashboard.");
    }
    return row;
  },
};

function toIssueDto(
  row: {
    id: string;
    key: string;
    title: string;
    type: string;
    status: string;
    priority: string;
    storyPoints: number | null;
    dueDate: Date | null;
    updatedAt: Date;
    createdAt: Date;
    version: number;
    projectId: string;
    project: { key: string; name: string };
    assignee: { id: string; name: string; avatarUrl: string | null } | null;
    parentId?: string | null;
    parent?: { key: string } | null;
    _count?: { linksIn: number };
  },
  now: Date,
): CrossProjectIssueDto {
  return {
    id: row.id,
    key: row.key,
    title: row.title,
    type: row.type as CrossProjectIssueDto["type"],
    status: row.status as CrossProjectIssueDto["status"],
    priority: row.priority as CrossProjectIssueDto["priority"],
    storyPoints: row.storyPoints,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    dueOverdue: isOverdue(row.dueDate, row.status === "DONE", now),
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    version: row.version,
    projectId: row.projectId,
    projectKey: row.project.key,
    projectName: row.project.name,
    assignee: row.assignee,
    parentId: row.parentId ?? null,
    parentKey: row.parent?.key,
    blockedBy: row._count?.linksIn ?? 0,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "P2002"
  );
}

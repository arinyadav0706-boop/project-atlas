import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { IssueSortDto } from "@/features/issues/types/issue-sort.types";
import type { MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import type {
  BreakdownByDto,
  DeliveryWidgetDataDto,
  WidgetTypeDto,
} from "@/features/dashboards/types/dashboard.types";

// What a card counts, in words (25_dashboards §5 Footer). A number with no
// definition beside it is what makes a dashboard untrustworthy, so every card
// spells its filter out — in the lower-case "type = Bug · not Done" voice of
// Stitch 17, shorter than the Issues page's chips because it shares a line.

const TYPE = { EPIC: "Epic", STORY: "Story", TASK: "Task", BUG: "Bug", SUBTASK: "Subtask" } as const;
const STATUS = { TODO: "To do", IN_PROGRESS: "In progress", IN_REVIEW: "In review", DONE: "Done" } as const;
const PRIORITY = { HIGHEST: "Highest", HIGH: "High", MEDIUM: "Medium", LOW: "Low", LOWEST: "Lowest" } as const;
const DUE = { TODAY: "due today", OVERDUE: "overdue", THIS_WEEK: "due this week", NONE: "no due date" } as const;
const BY = { STATUS: "by status", PRIORITY: "by priority", TYPE: "by type", ASSIGNEE: "by assignee" } as const;

/** How a list card is ordered, as its footer says it. */
export const SORT_PHRASE: Record<IssueSortDto, string> = {
  UPDATED_DESC: "recently updated",
  UPDATED_ASC: "least recently updated",
  CREATED_DESC: "newest first",
  CREATED_ASC: "oldest first",
  DUE_DATE_ASC: "due soonest",
  DUE_DATE_DESC: "due latest",
  PRIORITY_DESC: "highest priority first",
  PRIORITY_ASC: "lowest priority first",
  KEY_ASC: "key, A to Z",
  KEY_DESC: "key, Z to A",
};

/** "Sun Nov 22", as Stitch 17 writes it (no comma, which en-US would add). */
function day(value: string): string {
  const date = new Date(value);
  const part = (options: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
  return `${part({ weekday: "short" })} ${part({ month: "short" })} ${part({ day: "numeric" })}`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * The filter's clauses, in a fixed order. Empty means every issue. Who and
 * when come before the status, as in Stitch 17's "no assignee · not Done".
 */
export function filterPhrases(filter: IssueFilter, currentUserId: string): string[] {
  const out: string[] = [];
  if (filter.type) out.push(`type = ${TYPE[filter.type]}`);
  if (filter.subtask === "only") out.push("subtasks only");
  if (filter.subtask === "exclude") out.push("no subtasks");
  if (filter.assigneeId) out.push(filter.assigneeId === currentUserId ? "assigned to me" : "one assignee");
  else if (filter.unassigned) out.push("no assignee");
  if (filter.reporterId) out.push(filter.reporterId === currentUserId ? "reported by me" : "one reporter");
  if (filter.mentionedUserId) out.push(filter.mentionedUserId === currentUserId ? "mentions me" : "mentions one person");
  if (filter.due) out.push(DUE[filter.due]);
  else if (filter.dueFrom && filter.dueTo) out.push(`due ${day(filter.dueFrom)} to ${day(filter.dueTo)}`);
  else if (filter.dueFrom) out.push(`due from ${day(filter.dueFrom)}`);
  else if (filter.dueTo) out.push(`due by ${day(filter.dueTo)}`);
  if (filter.startFrom && filter.startTo) {
    out.push(filter.startFrom === filter.startTo ? `starts ${day(filter.startFrom)}` : `starts ${day(filter.startFrom)} to ${day(filter.startTo)}`);
  } else if (filter.startFrom) out.push(`starts from ${day(filter.startFrom)}`);
  else if (filter.startTo) out.push(`starts by ${day(filter.startTo)}`);
  if (filter.completedFrom && filter.completedTo) out.push(`completed ${day(filter.completedFrom)} to ${day(filter.completedTo)}`);
  else if (filter.completedFrom) out.push(`completed from ${day(filter.completedFrom)}`);
  else if (filter.completedTo) out.push(`completed by ${day(filter.completedTo)}`);
  if (filter.status) out.push(`status = ${STATUS[filter.status]}`);
  else if (filter.openOnly) out.push("not Done");
  if (filter.priority) out.push(`priority = ${PRIORITY[filter.priority]}`);
  if (filter.blocked !== undefined) out.push(filter.blocked ? "blocked" : "not blocked");
  if (filter.hasEstimate !== undefined) out.push(filter.hasEstimate ? "estimated" : "no estimate");
  if (filter.sprintId) out.push("one sprint");
  if (filter.teamId) out.push("one team");
  // A named team wins over noTeam, as in the query (04_issues BR-22).
  else if (filter.noTeam) out.push("no team");
  if (filter.epicId) out.push("one epic");
  else if (filter.noEpic) out.push("no epic");
  if (filter.parentId) out.push("subtasks of one issue");
  if (filter.labelIds?.length) out.push(plural(filter.labelIds.length, "label"));
  if (filter.componentIds?.length) out.push(plural(filter.componentIds.length, "component"));
  if (filter.customFields?.length) out.push(plural(filter.customFields.length, "field"));
  if (filter.search) out.push(`“${filter.search}”`);
  return out;
}

/**
 * The footer line for a card built from its own filter. A saved-view card
 * names its view instead, so this is not called for one.
 */
export function describeWidget(input: {
  type: WidgetTypeDto;
  filter: IssueFilter;
  breakdownBy: BreakdownByDto | null;
  sort: IssueSortDto | null;
  projectsInScope: number;
  currentUserId: string;
}): string {
  const parts = filterPhrases(input.filter, input.currentUserId);
  if (parts.length === 0) parts.push("all issues");
  if (input.type === "BREAKDOWN" && input.breakdownBy) parts.push(BY[input.breakdownBy]);
  if (input.type === "LIST") parts.push(SORT_PHRASE[input.sort ?? "UPDATED_DESC"]);
  // A report's reach says so, as a delivery card's footer does (ADR-0098).
  parts.push(
    input.filter.scope === "all"
      ? `all ${plural(input.projectsInScope, "active project")}`
      : plural(input.projectsInScope, "project"),
  );
  return parts.join(" · ");
}

/**
 * A delivery card's footer (BR-15): what it draws, over which weeks, and that
 * it counts every active project — so two viewers of a shared dashboard know
 * these numbers are the same for both of them, unlike the issue cards beside.
 */
export function describeDeliveryWidget(data: DeliveryWidgetDataDto): string {
  const parts: string[] = [];
  if (data.kind === "throughput") parts.push("finished per week");
  else if (data.kind === "cycleTime") parts.push("median and 85th percentile by week finished");
  else parts.push("open by status · done in range", data.groupBy === "TEAM" ? "by team" : "by project");
  parts.push(`last ${data.range.weeks} weeks`);
  if (data.scope.project) parts.push(data.scope.project.key);
  else parts.push(`all ${plural(data.projectsCounted, "active project")}`);
  if (data.scope.team) parts.push(`team ${data.scope.team}`);
  return parts.join(" · ");
}

/** The number card's tile: the clearest thing its filter is about. Stitch 17's
 *  bright pink and violet pass 3:1 as icons; orange does not, so it keeps -ink. */
export function statIcon(filter: IssueFilter): { icon: MaterialSymbolName; tone: string } {
  switch (filter.type) {
    case "BUG":
      return { icon: ms.bug_report_fill1, tone: "bg-[#FCE8EF] text-cat-pink dark:bg-cat-pink-tint" };
    case "EPIC":
      return { icon: ms.bolt_fill1, tone: "bg-cat-violet-tint text-cat-violet-ink" };
    case "STORY":
      return { icon: ms.bookmark_fill1, tone: "bg-cat-green-tint text-cat-green-ink" };
    case "TASK":
      return { icon: ms.check_box_fill1, tone: "bg-cat-blue-tint text-cat-blue-ink" };
    case "SUBTASK":
      return { icon: ms.subdirectory_arrow_right_opsz24, tone: "bg-cat-cyan-tint text-cat-cyan-ink" };
  }
  if (filter.due || filter.dueFrom || filter.dueTo) {
    return { icon: ms.calendar_today_fill1, tone: "bg-cat-orange-tint text-cat-orange-ink" };
  }
  if (filter.assigneeId || filter.unassigned) {
    return { icon: ms.person_fill1, tone: "bg-[#F1EDFB] text-cat-violet dark:bg-cat-violet-tint" };
  }
  return { icon: ms.tag, tone: "bg-accent-tint text-accent" };
}

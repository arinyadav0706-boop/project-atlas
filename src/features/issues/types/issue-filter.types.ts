import type {
  IssuePriorityDto,
  IssueStatusDto,
  IssueTypeDto,
} from "@/features/issues/types/issue.types";
import type { CustomFieldPredicate } from "@/features/custom-fields/lib/field-predicate";

// The composable issue filter, shared by every project-level list view
// (ADR-0008, generalised). Any subset may be empty; present fields combine
// with AND.
//
// This lives in `features/issues` rather than in the Board because the Board is
// not its owner — it was merely its first consumer. Backlog now reads the same
// shape, and a new consumer (list view, saved filters, an export) adds a
// consumer, not a second filter language. One type, one `where` builder
// (`issue-filter.repository.ts`), so two surfaces cannot drift into disagreeing
// about what "assignee = X" means.
export interface IssueFilter {
  /**
   * Narrows a cross-project query to these projects (ADR-0040 §1).
   *
   * It is NOT the query's scope. The service resolves what the viewer may see
   * from membership and intersects; a project named here that the viewer
   * cannot access is dropped. Project-scoped surfaces (Board, Backlog) ignore
   * this field — their project comes from the route.
   */
  projectIds?: string[];
  /**
   * `all`: read every ACTIVE project in the organization — the reach 03_projects
   * BR-7 already gives everyone — instead of the viewer's member projects
   * (22_saved_views BR-2b, ADR-0098). Cross-project reports set it on their
   * links so a list holds what its number counted. A lens, not a grant: write
   * access still comes from membership. Project-scoped surfaces ignore it.
   */
  scope?: "all";
  /**
   * Board expresses status as columns and Backlog ignores it, which is why the
   * shared filter did not need it until a flat cross-project list existed.
   */
  status?: IssueStatusDto;
  /**
   * Everything except DONE.
   *
   * "Open" is the single most-asked question in a tracker and cannot be spelled
   * with `status`, which holds one value. It also makes the Workload banner's
   * link mean what the banner says: that sentence counts OPEN unestimated
   * issues, and without this the link showed finished ones too.
   *
   * Ignored when `status` is set — the specific answer wins over the coarse one.
   */
  openOnly?: boolean;
  /**
   * Tri-state. `false` is "nobody has estimated this" — the query behind
   * Workload's estimate-coverage banner (UI-6).
   */
  hasEstimate?: boolean;
  sprintId?: string;
  epicId?: string;
  /**
   * No epic: the Backlog's "No epic" group pages through this (ADR-0065).
   * A named `epicId` wins over it, like `assigneeId` over `unassigned`.
   */
  noEpic?: true;
  assigneeId?: string;
  /**
   * Assigned to a direct member of this team (22_saved_views BR-14a) — the
   * membership Workload reads, so its "View unestimated" link lists the
   * team the banner counted. Narrows; another org's team matches nobody.
   */
  teamId?: string;
  /**
   * Assigned to someone Delivery's rollup counts under "No team" (RP-22,
   * ADR-0092 §4): a person in no live team, or a deactivated account, whose
   * issues no team's number counts. A named `teamId` wins over it.
   */
  noTeam?: true;
  /** Nobody is assigned. A named `assigneeId` wins over it. */
  unassigned?: true;
  /** Reported by this person (22_saved_views BR-14b). */
  reporterId?: string;
  /**
   * A live comment on the issue mentions this person (22_saved_views BR-14b) —
   * Home's "Mentioned" tab as a list, so its "View all" lands on the same set.
   */
  mentionedUserId?: string;
  /**
   * A due date in words, resolved when the list is READ (22_saved_views BR-13).
   * A saved view that stored the dates behind "this week" would be wrong by
   * next Monday, and nobody would be told.
   */
  due?: DueWindow;
  /** Exact days (`YYYY-MM-DD`), both included. Ignored when `due` is set. */
  dueFrom?: string;
  dueTo?: string;
  /**
   * What `due` is measured from: the organization's today, `YYYY-MM-DD`
   * (ADR-0095). Set by the SERVICE from `orgClock`, never parsed from a
   * request or saved with a view; the schema has no such key, so a client
   * can't move "today". Absent means the UTC date.
   */
  today?: string;
  /**
   * The organization's zone (ADR-0095), set with `today` by the service. It
   * turns `completedFrom`/`completedTo` days into the instants those org days
   * began and ended. Absent means UTC.
   */
  timeZone?: string;
  /**
   * Exact start days (`YYYY-MM-DD`), both included — the same convention as
   * `dueFrom`/`dueTo`, so "started today" is one question (04_issues BR-20).
   * An issue with no start date never matches a start range.
   */
  startFrom?: string;
  startTo?: string;
  /**
   * Resolved on these days (`YYYY-MM-DD`), both included, on the
   * organization's clock (`timeZone`, ADR-0095; 04_issues BR-17). A resolution date implies Done, so no status is needed with it.
   * Home's Completed card links here with the days it counted.
   */
  completedFrom?: string;
  completedTo?: string;
  type?: IssueTypeDto;
  /**
   * Whether subtasks take part in this query (ADR-0045 §6) — Jira's
   * `type != Sub-task`, as a first-class control rather than a type filter
   * someone has to remember.
   *
   * Absent means "include them", which is what a cross-project list, a saved
   * view and a dashboard widget should all do: a subtask is a real open issue
   * and hiding it from a count would make the count wrong.
   *
   * The Backlog pins `exclude` and does not let a caller override it — a
   * backlog listing subtasks is not a backlog (BR-5).
   */
  subtask?: "only" | "exclude";
  /** The subtasks of this one issue. Children of an epic are `epicId`. */
  parentId?: string;
  /**
   * Issues with at least one **open** blocker (ADR-0046 §7) — the query behind
   * "what is my team waiting on".
   *
   * Deliberately open blockers, not any blocker: an issue blocked by work that
   * is already finished is not blocked. `false` is the complement (nothing
   * unfinished is in its way), which is why this is tri-state rather than a
   * truthiness check.
   */
  blocked?: boolean;
  priority?: IssuePriorityDto;
  labelIds?: string[];
  componentIds?: string[];
  /** Words in the title, or an issue key or number (22_saved_views BR-15). */
  search?: string;
  /**
   * Custom-field predicates (ADR-0043). The open-ended part of an otherwise
   * closed shape.
   *
   * A predicate carries a field id but NOT its type: the service resolves that
   * from the definitions, because a client-supplied type could aim a NUMBER
   * field at the text column. Predicates naming an unknown or deleted field are
   * dropped rather than erroring, so a saved view outliving one of its fields
   * still opens.
   */
  customFields?: CustomFieldPredicate[];
}

/** Defined once, in 12_Metrics: Due today, Overdue, Due this week. NONE is "no due date". */
export const DUE_WINDOWS = ["TODAY", "OVERDUE", "THIS_WEEK", "NONE"] as const;
export type DueWindow = (typeof DUE_WINDOWS)[number];

// Longest reasonable free-text query. Bounded so a filter can never become an
// unbounded scan driver, and so the value is safe to echo back to the client.
export const MAX_ISSUE_SEARCH_LENGTH = 100;

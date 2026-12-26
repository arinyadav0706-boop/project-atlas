// One issue's history (04_issues BR-13, ADR-0061).

export const ACTIVITY_FILTERS = ["all", "status", "comments", "files", "time"] as const;
export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number];

export type ActivityCategory = "status" | "comments" | "files" | "time" | "other";

/**
 * The actions the tab shows, by filter. A closed list on purpose: a new audit
 * action about an issue stays out until someone decides how it reads, rather
 * than appearing with whatever its payload happens to hold.
 */
export const ACTIVITY_ACTIONS = {
  status: ["ISSUE_STATUS_CHANGED"],
  comments: ["COMMENT_CREATED", "COMMENT_UPDATED", "COMMENT_DELETED"],
  files: ["ATTACHMENT_UPLOADED", "ATTACHMENT_DELETED"],
  time: ["WORKLOG_CREATED", "WORKLOG_UPDATED", "WORKLOG_DELETED", "ISSUE_ESTIMATE_SET"],
  other: [
    "ISSUE_CREATED",
    "ISSUE_FIELDS_CHANGED",
    "ISSUE_ASSIGNEE_CHANGED",
    "ISSUE_SPRINT_CHANGED",
    "ISSUE_LABELS_SET",
    "ISSUE_COMPONENTS_SET",
    // Checklists (41_checklists BR-10). Reorders are never written, so never shown.
    "CHECKLIST_ITEM_ADDED",
    "CHECKLIST_ITEM_UPDATED",
    "CHECKLIST_ITEM_CHECKED",
    "CHECKLIST_ITEM_UNCHECKED",
    "CHECKLIST_ITEM_DELETED",
    "CHECKLIST_ITEM_RESTORED",
    "CHECKLIST_ITEM_CONVERTED",
  ],
} as const satisfies Record<ActivityCategory, readonly string[]>;

export interface ActivityActorDto {
  /** AUTOMATION is a rule, never a person (31_automations BR-3). */
  kind: "USER" | "AUTOMATION" | "SYSTEM";
  id: string | null;
  name: string;
  avatarUrl: string | null;
}

/** Display-ready: ids are already names, keys or "a deleted sprint". */
export interface ActivityChangeDto {
  field: string;
  from: string | null;
  to: string | null;
}

export interface IssueActivityDto {
  id: string;
  action: string;
  category: ActivityCategory;
  at: string;
  actor: ActivityActorDto;
  changes: ActivityChangeDto[];
  commentId: string | null;
  fileName: string | null;
  minutes: number | null;
}

export interface IssueActivityPageDto {
  items: IssueActivityDto[];
  nextCursor: string | null;
}

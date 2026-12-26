// The typed audit-action taxonomy (ADR-0022 §2). New admin writes use these
// constants instead of free strings so actions are enumerable and typo-proof.
// Existing string actions across other services (ISSUE_STATUS_CHANGED, etc.)
// keep working and migrate here opportunistically — no big-bang rewrite.
export const AuditAction = {
  ORG_SETTINGS_CHANGED: "ORG_SETTINGS_CHANGED",
  FEATURE_FLAG_CHANGED: "FEATURE_FLAG_CHANGED",
  // User lifecycle (14_user_management.md).
  USER_INVITED: "USER_INVITED",
  USER_ROLE_CHANGED: "USER_ROLE_CHANGED",
  USER_STATUS_CHANGED: "USER_STATUS_CHANGED",
  // Capability grants (ADR-0083).
  CAPABILITY_GRANTED: "CAPABILITY_GRANTED",
  CAPABILITY_REVOKED: "CAPABILITY_REVOKED",
  // Teams & Hierarchy (20_teams.md).
  TEAM_CREATED: "TEAM_CREATED",
  TEAM_UPDATED: "TEAM_UPDATED",
  TEAM_DELETED: "TEAM_DELETED",
  TEAM_MEMBER_ADDED: "TEAM_MEMBER_ADDED",
  TEAM_MEMBER_REMOVED: "TEAM_MEMBER_REMOVED",
  // Project membership (03_projects.md BR-8). Role changes are ROLE_CHANGED,
  // which predates this list.
  PROJECT_MEMBER_ADDED: "PROJECT_MEMBER_ADDED",
  PROJECT_MEMBER_REMOVED: "PROJECT_MEMBER_REMOVED",
  // Project requests (03_projects.md BR-21, ADR-0090).
  PROJECT_REQUESTED: "PROJECT_REQUESTED",
  PROJECT_REQUEST_APPROVED: "PROJECT_REQUEST_APPROVED",
  PROJECT_REQUEST_DECLINED: "PROJECT_REQUEST_DECLINED",
  PROJECT_REQUEST_CANCELLED: "PROJECT_REQUEST_CANCELLED",
  // Custom fields (24_custom_fields.md). Definitions are audited; individual
  // VALUE changes are not — those are issue history, not control-plane
  // changes, and one audit row per keystroke-saved field would drown the log.
  CUSTOM_FIELD_CREATED: "CUSTOM_FIELD_CREATED",
  CUSTOM_FIELD_UPDATED: "CUSTOM_FIELD_UPDATED",
  CUSTOM_FIELD_DELETED: "CUSTOM_FIELD_DELETED",
  // Timesheet admin (39_timesheet_admin.md BR-26, ADR-0084 §7).
  ACTIVITY_CREATED: "ACTIVITY_CREATED",
  ACTIVITY_UPDATED: "ACTIVITY_UPDATED",
  ACTIVITY_ARCHIVED: "ACTIVITY_ARCHIVED",
  ACTIVITY_RESTORED: "ACTIVITY_RESTORED",
  ACTIVITY_CATEGORY_CREATED: "ACTIVITY_CATEGORY_CREATED",
  ACTIVITY_CATEGORY_UPDATED: "ACTIVITY_CATEGORY_UPDATED",
  ACTIVITY_CATEGORY_ARCHIVED: "ACTIVITY_CATEGORY_ARCHIVED",
  ACTIVITY_CATEGORY_RESTORED: "ACTIVITY_CATEGORY_RESTORED",
  CLIENT_CREATED: "CLIENT_CREATED",
  CLIENT_UPDATED: "CLIENT_UPDATED",
  CLIENT_ARCHIVED: "CLIENT_ARCHIVED",
  CLIENT_RESTORED: "CLIENT_RESTORED",
  TIMESHEET_POLICY_CREATED: "TIMESHEET_POLICY_CREATED",
  TIMESHEET_POLICY_UPDATED: "TIMESHEET_POLICY_UPDATED",
  TIMESHEET_POLICY_CANCELLED: "TIMESHEET_POLICY_CANCELLED",
  TIME_EXPORTED: "TIME_EXPORTED",
  // A manager or org-wide viewer opened someone else's work (ADR-0096 §4):
  // one row per viewer, person, surface and UTC day.
  MANAGEMENT_VIEW: "MANAGEMENT_VIEW",
} as const;

export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

/**
 * Every action the services write, with the words the Audit log's Action
 * filter shows (ADR-0081 §3). Most of these predate `AuditAction` and are
 * written as free strings; this is the one place that lists them all.
 * `audit-actions.test.ts` reads the source of every audit writer and fails
 * when an action is missing here, so the filter can't silently fall behind.
 */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  // Organization & flags
  ORG_SETTINGS_CHANGED: "Organization settings changed",
  FEATURE_FLAG_CHANGED: "Feature flag changed",
  // People
  USER_INVITED: "User invited",
  USER_ROLE_CHANGED: "User role changed",
  USER_STATUS_CHANGED: "User activated or deactivated",
  CAPABILITY_GRANTED: "Access granted",
  CAPABILITY_REVOKED: "Access removed",
  SIGNIN_RATE_LIMITED: "Sign-in rate limited",
  SIGNIN_REJECTED_DOMAIN: "Sign-in refused: email domain",
  SIGNIN_REJECTED_NO_PROVISIONING: "Sign-in refused: no account",
  SIGNIN_REJECTED_DEACTIVATED: "Sign-in refused: deactivated",
  SIGNIN_REJECTED_AMBIGUOUS_EMAIL: "Sign-in refused: two accounts share the email",
  // Teams
  TEAM_CREATED: "Team created",
  TEAM_UPDATED: "Team updated",
  TEAM_DELETED: "Team deleted",
  TEAM_MEMBER_ADDED: "Team member added",
  TEAM_MEMBER_REMOVED: "Team member removed",
  // Projects
  PROJECT_DELETED: "Project deleted",
  PROJECT_UPDATED: "Project client or billable changed",
  PROJECT_MEMBER_ADDED: "Project member added",
  PROJECT_MEMBER_REMOVED: "Project member removed",
  PROJECT_REQUESTED: "Project requested",
  PROJECT_REQUEST_APPROVED: "Project request approved",
  PROJECT_REQUEST_DECLINED: "Project request declined",
  PROJECT_REQUEST_CANCELLED: "Project request cancelled",
  ROLE_CHANGED: "Project role changed",
  LABEL_CREATED: "Label created",
  LABEL_UPDATED: "Label updated",
  LABEL_DELETED: "Label deleted",
  COMPONENT_CREATED: "Component created",
  COMPONENT_UPDATED: "Component updated",
  COMPONENT_DELETED: "Component deleted",
  CUSTOM_FIELD_CREATED: "Custom field created",
  CUSTOM_FIELD_UPDATED: "Custom field updated",
  CUSTOM_FIELD_DELETED: "Custom field deleted",
  // Issues
  ISSUE_CREATED: "Issue created",
  ISSUE_FIELDS_CHANGED: "Issue fields changed",
  ISSUE_STATUS_CHANGED: "Issue status changed",
  ISSUE_ASSIGNEE_CHANGED: "Issue assignee changed",
  ISSUE_SPRINT_CHANGED: "Issue sprint changed",
  ISSUE_LABELS_SET: "Issue labels set",
  ISSUE_COMPONENTS_SET: "Issue components set",
  ISSUE_ESTIMATE_SET: "Issue estimate set",
  COMMENT_CREATED: "Comment added",
  COMMENT_UPDATED: "Comment edited",
  COMMENT_DELETED: "Comment deleted",
  ATTACHMENT_UPLOADED: "File uploaded",
  ATTACHMENT_DELETED: "File deleted",
  // Checklists (41_checklists BR-10)
  CHECKLIST_ITEM_ADDED: "Checklist item added",
  CHECKLIST_ITEM_UPDATED: "Checklist item edited",
  CHECKLIST_ITEM_CHECKED: "Checklist item checked",
  CHECKLIST_ITEM_UNCHECKED: "Checklist item unchecked",
  CHECKLIST_ITEM_DELETED: "Checklist item deleted",
  CHECKLIST_ITEM_RESTORED: "Checklist item restored",
  CHECKLIST_ITEM_CONVERTED: "Checklist item turned into a subtask",
  // Time
  WORKLOG_CREATED: "Time logged",
  WORKLOG_UPDATED: "Logged time changed",
  WORKLOG_DELETED: "Logged time deleted",
  TIMESHEET_CREATED: "Timesheet created",
  TIMESHEET_SUBMITTED: "Timesheet submitted",
  TIMESHEET_RECALLED: "Timesheet recalled",
  TIMESHEET_APPROVAL_DECIDED: "Timesheet approval recorded",
  TIMESHEET_APPROVED: "Timesheet approved",
  TIMESHEET_AUTO_APPROVED: "Timesheet auto-approved",
  TIMESHEET_RETURNED: "Timesheet returned",
  TIMESHEET_ROW_RETURNED: "Timesheet row returned",
  TIMESHEET_UNLOCKED: "Timesheet unlocked",
  TIMESHEET_REOPENED: "Timesheet reopened",
  TIMESHEET_ROW_ADDED: "Timesheet row added",
  TIMESHEET_ROW_UPDATED: "Timesheet row changed",
  TIMESHEET_ROW_REMOVED: "Timesheet row removed",
  TIMESHEET_ROW_MOVED: "Timesheet row moved",
  TIMESHEET_ROWS_COPIED: "Timesheet rows copied",
  PINNED_ROW_CREATED: "Timesheet row pinned",
  PINNED_ROW_REMOVED: "Timesheet row unpinned",
  // Timesheet admin
  ACTIVITY_CREATED: "Activity created",
  ACTIVITY_UPDATED: "Activity changed",
  ACTIVITY_ARCHIVED: "Activity archived",
  ACTIVITY_RESTORED: "Activity restored",
  ACTIVITY_CATEGORY_CREATED: "Activity category created",
  ACTIVITY_CATEGORY_UPDATED: "Activity category changed",
  ACTIVITY_CATEGORY_ARCHIVED: "Activity category archived",
  ACTIVITY_CATEGORY_RESTORED: "Activity category restored",
  CLIENT_CREATED: "Client created",
  CLIENT_UPDATED: "Client changed",
  CLIENT_ARCHIVED: "Client archived",
  CLIENT_RESTORED: "Client restored",
  TIMESHEET_POLICY_CREATED: "Timesheet policy change scheduled",
  TIMESHEET_POLICY_UPDATED: "Scheduled policy change edited",
  TIMESHEET_POLICY_CANCELLED: "Scheduled policy change cancelled",
  TIME_EXPORTED: "Time exported",
  // Management reads (ADR-0096 §4)
  MANAGEMENT_VIEW: "Someone's work viewed",
};

/** "TIMESHEET_ROW_ADDED" → "Timesheet row added", for an action not (yet) listed. */
export function auditActionLabel(action: string): string {
  const known = AUDIT_ACTION_LABELS[action];
  if (known) return known;
  const words = action.toLowerCase().split("_").filter(Boolean).join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The Action filter's options, A→Z by label. */
export const AUDIT_ACTION_OPTIONS: { value: string; label: string }[] = Object.entries(
  AUDIT_ACTION_LABELS,
)
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label));

/** Entity types as the trail stores them, and as a person reads them. */
export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  Organization: "Organization",
  FeatureFlag: "Feature flag",
  User: "User",
  Team: "Team",
  Project: "Project",
  ProjectMember: "Project member",
  ProjectRequest: "Project request",
  Label: "Label",
  Component: "Component",
  CustomFieldDefinition: "Custom field",
  Issue: "Issue",
  Comment: "Comment",
  Attachment: "File",
  ChecklistItem: "Checklist item",
  Sprint: "Sprint",
  WorkLog: "Work log",
  Timesheet: "Timesheet",
  PinnedTimesheetRow: "Pinned row",
  Activity: "Activity",
  ActivityCategory: "Activity category",
  Client: "Client",
  TimesheetPolicy: "Timesheet policy",
};

export function auditEntityLabel(entityType: string): string {
  return AUDIT_ENTITY_LABELS[entityType] ?? entityType.replace(/([a-z])([A-Z])/g, "$1 $2");
}

export const AUDIT_ENTITY_OPTIONS: { value: string; label: string }[] = Object.entries(
  AUDIT_ENTITY_LABELS,
)
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label));

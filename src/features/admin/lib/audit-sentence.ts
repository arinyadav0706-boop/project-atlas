import { DEFAULT_STATUSES } from "@/features/workflow/lib/defaults";
import type { AuditSummaryDto, AuditSummaryPart } from "@/features/admin/types/admin.types";
import { auditActionLabel } from "@/features/admin/audit/audit-actions";

// One plain sentence per audit row, without the actor (Stitch 25d, ADR-0081 §2).
//
// Pure: the service resolves every id on the page in batched reads and hands
// the maps in. A name that is gone reads as "a deleted …", never as an id,
// and an action with no sentence of its own reads as its label.

type Json = Record<string, unknown>;

export interface AuditRowInput {
  action: string;
  entityType: string;
  entityId: string;
  beforeData: Json | null;
  afterData: Json | null;
}

export interface AuditNameMaps {
  users: Map<string, string>;
  /** Issue id → key. */
  issues: Map<string, string>;
  projects: Map<string, string>;
  members: Map<string, { userId: string; projectId: string }>;
  teams: Map<string, string>;
  sprints: Map<string, string>;
  labels: Map<string, string>;
  components: Map<string, string>;
  fields: Map<string, string>;
  organization: string | null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A status as the person saw it; pre-ADR-0049 rows hold only the category. */
function statusName(snapshot: Json): string | null {
  const status = str(snapshot.status);
  if (status === null) return null;
  if (snapshot.category !== undefined) return status;
  return DEFAULT_STATUSES.find((d) => d.category === status)?.name ?? status;
}

/** "ADMIN" → "Admin", "IN_REVIEW" → "In review". */
function word(value: unknown): string | null {
  const s = str(value);
  if (!s) return null;
  const lower = s.toLowerCase().replace(/_/g, " ");
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function hours(minutes: number | null): string | null {
  if (minutes === null) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}

const FIELD_WORDS: Record<string, string> = {
  title: "title",
  description: "description",
  type: "type",
  parentId: "parent",
  priority: "priority",
  epicId: "epic",
  storyPoints: "story points",
  startDate: "start date",
  dueDate: "due date",
};

const SIMPLE_FIELDS = new Set(["priority", "type", "storyPoints", "startDate", "dueDate"]);

function list(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** What a management read opened (ADR-0096 §4), by the row's `surface`. */
const MANAGEMENT_SURFACE: Record<string, string> = {
  WORKLOAD: "workload",
  TIMESHEET: "timesheet",
  TIME_REPORT: "time report",
  ISSUES: "issues",
};

/** "2026-12-21" → "21 Dec 2026"; anything else as stored. */
function isoDay(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const t = (text: string): AuditSummaryPart => ({ text });
const code = (text: string): AuditSummaryPart => ({ text, mono: true });

function summary(
  parts: AuditSummaryPart[],
  from: string | null = null,
  to: string | null = null,
  toTone: AuditSummaryDto["toTone"] = "blue",
): AuditSummaryDto {
  return { parts, from, to, toTone };
}

/** The name of the row's own entity, or null where it has none worth showing. */
export function entityNameOf(row: AuditRowInput, names: AuditNameMaps): string | null {
  const before = row.beforeData ?? {};
  const after = row.afterData ?? {};
  const own = str(after.name) ?? str(before.name);
  switch (row.entityType) {
    case "Issue":
      return names.issues.get(row.entityId) ?? str(after.key) ?? null;
    case "User":
      return names.users.get(row.entityId) ?? (row.entityId.includes("@") ? row.entityId : null);
    case "Team":
      return names.teams.get(row.entityId) ?? own;
    case "Project":
      return names.projects.get(row.entityId) ?? own;
    case "ProjectMember": {
      const member = names.members.get(row.entityId);
      const userId = member?.userId ?? str(after.userId) ?? str(before.userId);
      const projectId = member?.projectId ?? str(after.projectId) ?? str(before.projectId);
      const user = userId ? names.users.get(userId) : undefined;
      const project = projectId ? names.projects.get(projectId) : undefined;
      return user && project ? `${user} in ${project}` : (user ?? null);
    }
    case "Label":
      return names.labels.get(row.entityId) ?? own;
    case "Component":
      return names.components.get(row.entityId) ?? own;
    case "CustomFieldDefinition":
      return names.fields.get(row.entityId) ?? own;
    case "FeatureFlag":
      return row.entityId;
    case "Organization":
      return names.organization;
    case "Sprint":
      return names.sprints.get(row.entityId) ?? own;
    case "ProjectRequest":
      return own;
    default:
      return null;
  }
}

const SIGN_IN_REASON: Record<string, string> = {
  SIGNIN_REJECTED_DOMAIN: "its domain isn't allowed",
  SIGNIN_REJECTED_NO_PROVISIONING: "there's no account",
  SIGNIN_REJECTED_DEACTIVATED: "the account is deactivated",
  SIGNIN_REJECTED_AMBIGUOUS_EMAIL: "two accounts share this email apart from letter case",
};

const TIMESHEET_VERB: Record<string, string> = {
  TIMESHEET_CREATED: "started a timesheet",
  TIMESHEET_SUBMITTED: "submitted a timesheet",
  TIMESHEET_RECALLED: "recalled a submitted timesheet",
  TIMESHEET_APPROVAL_DECIDED: "approved their part of a timesheet",
  TIMESHEET_APPROVED: "approved a timesheet",
  TIMESHEET_AUTO_APPROVED: "auto-approved a timesheet",
  TIMESHEET_RETURNED: "returned a timesheet",
  TIMESHEET_ROW_RETURNED: "returned a timesheet row",
  TIMESHEET_UNLOCKED: "unlocked a timesheet",
  TIMESHEET_REOPENED: "reopened a timesheet",
  TIMESHEET_ROW_ADDED: "added a timesheet row",
  TIMESHEET_ROW_UPDATED: "changed a timesheet row",
  TIMESHEET_ROW_REMOVED: "removed a timesheet row",
  TIMESHEET_ROW_MOVED: "moved a timesheet row",
  TIMESHEET_ROWS_COPIED: "copied last week's timesheet rows",
  PINNED_ROW_CREATED: "pinned a timesheet row",
  PINNED_ROW_REMOVED: "unpinned a timesheet row",
};

export function auditSummary(row: AuditRowInput, names: AuditNameMaps): AuditSummaryDto {
  const before = row.beforeData ?? {};
  const after = row.afterData ?? {};
  const user = (id: unknown) => {
    const s = str(id);
    return s ? (names.users.get(s) ?? "a removed user") : null;
  };
  const issueKey = (id: unknown) => {
    const s = str(id);
    return s ? (names.issues.get(s) ?? "a deleted issue") : null;
  };
  const issueOfRow = () =>
    issueKey(row.entityType === "Issue" ? row.entityId : (after.issueId ?? before.issueId));
  const entity = entityNameOf(row, names);
  const named = (fallback: string) => entity ?? fallback;
  const keyParts = (lead: string, key: string | null, tail = ""): AuditSummaryPart[] =>
    key
      ? [t(lead), code(key), ...(tail ? [t(tail)] : [])]
      : [t(tail ? `${lead} an issue ${tail}` : `${lead} an issue`)];

  switch (row.action) {
    // ── Issues ────────────────────────────────────────────────────────────
    case "ISSUE_CREATED":
      return summary(keyParts("created", issueOfRow()));
    case "ISSUE_STATUS_CHANGED":
      return summary(keyParts("changed status of", issueOfRow()), statusName(before), statusName(after));
    case "ISSUE_ASSIGNEE_CHANGED": {
      const to = user(after.assigneeId);
      return to
        ? summary(keyParts("assigned", issueOfRow(), `to ${to}`))
        : summary(keyParts("unassigned", issueOfRow()));
    }
    case "ISSUE_SPRINT_CHANGED": {
      const sprintId = str(after.sprintId);
      const sprint = sprintId ? (names.sprints.get(sprintId) ?? "a deleted sprint") : null;
      return summary(keyParts("moved", issueOfRow(), sprint ? `to ${sprint}` : "to the backlog"));
    }
    case "ISSUE_FIELDS_CHANGED": {
      const fields = Object.keys(after).filter((f) => f in FIELD_WORDS);
      const only = fields.length === 1 ? fields[0]! : null;
      const words = list(fields.map((f) => FIELD_WORDS[f]!)) || "fields";
      if (only && SIMPLE_FIELDS.has(only)) {
        const show = (v: unknown) => (v === null || v === undefined ? "None" : (word(v) ?? String(v)));
        return summary(keyParts(`changed ${words} of`, issueOfRow()), show(before[only]), show(after[only]));
      }
      return summary(keyParts(`changed ${words} of`, issueOfRow()));
    }
    case "ISSUE_LABELS_SET":
      return summary(keyParts("set the labels on", issueOfRow()));
    case "ISSUE_COMPONENTS_SET":
      return summary(keyParts("set the components on", issueOfRow()));
    case "ISSUE_ESTIMATE_SET": {
      const h = hours(num(after.estimateMinutes));
      return summary(keyParts("set the estimate of", issueOfRow(), h ? `to ${h}` : ""));
    }
    case "COMMENT_CREATED":
      return summary(keyParts("commented on", issueOfRow()));
    case "COMMENT_UPDATED":
      return summary(keyParts("edited a comment on", issueOfRow()));
    case "COMMENT_DELETED":
      return summary(keyParts("deleted a comment on", issueOfRow()));
    case "ATTACHMENT_UPLOADED":
      return summary(keyParts(`uploaded ${str(after.fileName) ?? "a file"} to`, issueOfRow()));
    case "ATTACHMENT_DELETED":
      return summary(keyParts(`deleted ${str(after.fileName) ?? "a file"} from`, issueOfRow()));
    case "CHECKLIST_ITEM_ADDED":
      return summary(keyParts("added a checklist item to", issueOfRow()));
    case "CHECKLIST_ITEM_UPDATED":
      return summary(keyParts("edited a checklist item on", issueOfRow()));
    case "CHECKLIST_ITEM_CHECKED":
      return summary(keyParts("checked a checklist item on", issueOfRow()));
    case "CHECKLIST_ITEM_UNCHECKED":
      return summary(keyParts("unchecked a checklist item on", issueOfRow()));
    case "CHECKLIST_ITEM_DELETED":
      return summary(keyParts("deleted a checklist item from", issueOfRow()));
    case "CHECKLIST_ITEM_RESTORED":
      return summary(keyParts("restored a checklist item on", issueOfRow()));
    case "CHECKLIST_ITEM_CONVERTED": {
      const key = str(after.subtaskKey);
      return summary(keyParts("turned a checklist item on", issueOfRow(), key ? `into subtask ${key}` : "into a subtask"));
    }
    case "WORKLOG_CREATED": {
      const h = hours(num(after.minutes));
      return summary(keyParts(h ? `logged ${h} on` : "logged time on", issueOfRow()));
    }
    case "WORKLOG_UPDATED":
      return summary(keyParts("changed logged time on", issueOfRow()));
    case "WORKLOG_DELETED":
      return summary(keyParts("deleted logged time on", issueOfRow()));

    // ── People ────────────────────────────────────────────────────────────
    case "USER_INVITED":
      return summary([t(`invited ${named(str(after.email) ?? "someone")} as ${word(after.orgRole) ?? "Member"}`)]);
    case "USER_ROLE_CHANGED": {
      const to = word(after.orgRole);
      return summary(
        [t(`changed ${named("a removed user")}'s role`)],
        word(before.orgRole),
        to,
        to === "Admin" ? "violet" : "grey",
      );
    }
    case "USER_STATUS_CHANGED":
      return summary([t(`${after.isActive === true ? "reactivated" : "deactivated"} ${named("a removed user")}`)]);
    // ADR-0083, ADR-0090: the grantable capabilities, in words.
    case "CAPABILITY_GRANTED":
      return summary([
        t(
          after.capability === "CREATE_PROJECTS"
            ? `let ${named("a removed user")} create projects`
            : `gave ${named("a removed user")} access to time reports`,
        ),
      ]);
    case "CAPABILITY_REVOKED":
      return summary([
        t(
          after.capability === "CREATE_PROJECTS"
            ? `stopped ${named("a removed user")} creating projects`
            : `removed ${named("a removed user")}'s access to time reports`,
        ),
      ]);
    case "MANAGEMENT_VIEW": {
      const what = MANAGEMENT_SURFACE[str(after.surface) ?? ""] ?? "work";
      const week = str(after.periodStart);
      return summary([t(`viewed ${named("a removed user")}'s ${what}${week ? ` for the week of ${isoDay(week)}` : ""}`)]);
    }
    case "SIGNIN_RATE_LIMITED":
      return summary([t(`slowed down repeated sign-ins for ${row.entityId}`)]);
    case "SIGNIN_REJECTED_DOMAIN":
    case "SIGNIN_REJECTED_NO_PROVISIONING":
    case "SIGNIN_REJECTED_DEACTIVATED":
    case "SIGNIN_REJECTED_AMBIGUOUS_EMAIL":
      return summary([t(`refused a sign-in from ${row.entityId}: ${SIGN_IN_REASON[row.action]}`)]);

    // ── Teams ─────────────────────────────────────────────────────────────
    case "TEAM_CREATED":
      return summary([t(`created the team ${named("a deleted team")}`)]);
    case "TEAM_UPDATED":
      return summary([t(`updated the team ${named("a deleted team")}`)]);
    case "TEAM_DELETED":
      return summary([t(`deleted the team ${named("a deleted team")}`)]);
    case "TEAM_MEMBER_ADDED":
      return summary([t(`added ${user(after.userId) ?? "someone"} to ${named("a deleted team")}`)]);
    case "TEAM_MEMBER_REMOVED":
      return summary([t(`removed ${user(after.userId) ?? "someone"} from ${named("a deleted team")}`)]);

    // ── Projects ──────────────────────────────────────────────────────────
    case "PROJECT_DELETED":
      return summary([t(`deleted the project ${str(before.name) ?? named("a deleted project")}`)]);
    case "PROJECT_MEMBER_ADDED":
    case "PROJECT_MEMBER_REMOVED": {
      const member = names.members.get(row.entityId);
      const data = row.action === "PROJECT_MEMBER_ADDED" ? after : before;
      const who = user(member?.userId ?? data.userId) ?? "someone";
      const projectId = member?.projectId ?? str(data.projectId);
      const project = projectId ? (names.projects.get(projectId) ?? "a deleted project") : "a project";
      return summary([
        t(row.action === "PROJECT_MEMBER_ADDED" ? `added ${who} to ${project}` : `removed ${who} from ${project}`),
      ]);
    }
    case "ROLE_CHANGED":
      return summary([t(`changed ${entity ?? "a member"}'s project role`)], word(before.role), word(after.role), "blue");
    // ADR-0090: the request's own name and key travel in the row.
    case "PROJECT_REQUESTED":
      return summary([t(`asked for the project ${named("a project")}`)]);
    case "PROJECT_REQUEST_APPROVED": {
      const key = str(after.key);
      const requester = user(after.requesterId);
      return summary([
        t(`approved ${requester ? `${requester}'s` : "a"} request and created ${named("a project")}`),
        ...(key ? [code(key)] : []),
      ]);
    }
    case "PROJECT_REQUEST_DECLINED": {
      const requester = user(after.requesterId);
      return summary([t(`declined ${requester ? `${requester}'s` : "a"} request for ${named("a project")}`)]);
    }
    case "PROJECT_REQUEST_CANCELLED":
      return summary([t(`cancelled their request for ${named("a project")}`)]);
    case "LABEL_CREATED":
    case "COMPONENT_CREATED":
    case "CUSTOM_FIELD_CREATED":
    case "LABEL_UPDATED":
    case "COMPONENT_UPDATED":
    case "CUSTOM_FIELD_UPDATED":
    case "LABEL_DELETED":
    case "COMPONENT_DELETED":
    case "CUSTOM_FIELD_DELETED": {
      const [kind, verb] = row.action.startsWith("LABEL")
        ? ["label", row.action.slice(6)]
        : row.action.startsWith("COMPONENT")
          ? ["component", row.action.slice(10)]
          : ["custom field", row.action.slice(13)];
      const past = verb === "CREATED" ? "created" : verb === "UPDATED" ? "updated" : "deleted";
      return summary([t(`${past} the ${kind} ${named(`a deleted ${kind}`)}`)]);
    }

    // ── Organization & flags ──────────────────────────────────────────────
    case "FEATURE_FLAG_CHANGED":
      if (after.isOverridden === false) return summary([t("reset"), code(row.entityId), t("to its default")]);
      return summary([t(after.enabled === true ? "turned on" : "turned off"), code(row.entityId)]);
    case "ORG_SETTINGS_CHANGED": {
      const changed = Object.keys(after).filter(
        (k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]),
      );
      const words = changed.map((k) =>
        k === "workingMinutesPerDay" || k === "workingHoursPerDay" || k === "workingDaysPerWeek"
          ? "working week"
          : k === "projectCreationPolicy"
            ? "who can create projects"
            : k,
      );
      const unique = [...new Set(words)];
      return summary([t(unique.length ? `changed the organization's ${list(unique)}` : "saved the organization settings")]);
    }

    default:
      return summary([t(TIMESHEET_VERB[row.action] ?? auditActionLabel(row.action))]);
  }
}

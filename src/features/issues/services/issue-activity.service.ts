import type { Actor } from "@/shared/types/actor";
import { ValidationError } from "@/shared/lib/errors";
import { DEFAULT_STATUSES } from "@/features/workflow/lib/defaults";
import { IssueService } from "@/features/issues/services/issue.service";
import {
  IssueActivityRepository,
  type ActivityCursor,
} from "@/features/issues/repositories/issue-activity.repository";
import {
  ACTIVITY_ACTIONS,
  type ActivityActorDto,
  type ActivityCategory,
  type ActivityChangeDto,
  type IssueActivityDto,
  type IssueActivityPageDto,
} from "@/features/issues/types/issue-activity.types";
import type { IssueActivityQuery } from "@/features/issues/validation/issue-activity.schemas";

type Json = Record<string, unknown>;

interface Row {
  id: string;
  actorId: string | null;
  action: string;
  entityId: string;
  beforeData: unknown;
  afterData: unknown;
  createdAt: Date;
}

const CATEGORY_OF = new Map<string, ActivityCategory>(
  (Object.entries(ACTIVITY_ACTIONS) as [ActivityCategory, readonly string[]][]).flatMap(
    ([category, actions]) => actions.map((action) => [action, category] as const),
  ),
);

const ALL_ACTIONS = Object.values(ACTIVITY_ACTIONS).flat();

const FIELD_ORDER = [
  "title",
  "description",
  "type",
  "parentId",
  "priority",
  "reporterId",
  "epicId",
  "storyPoints",
  "startDate",
  "dueDate",
];
const fieldRank = (field: string) => {
  const i = FIELD_ORDER.indexOf(field);
  return i === -1 ? FIELD_ORDER.length : i;
};

const asJson = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
const str = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;
/**
 * The status a person saw. Rows written before custom statuses (ADR-0049) hold
 * only the category code ({ status: "IN_PROGRESS" }); those read as the
 * default status of that category, never as the code.
 */
const statusName = (snapshot: Record<string, unknown>): string | null => {
  const status = str(snapshot.status);
  if (status === null) return null;
  if (snapshot.category !== undefined) return status;
  // The seeded name of that category, which is what those projects showed.
  return DEFAULT_STATUSES.find((d) => d.category === status)?.name ?? status;
};

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

export function encodeActivityCursor(row: { createdAt: Date; id: string }): string {
  return Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString("base64url");
}

export function decodeActivityCursor(cursor: string): ActivityCursor {
  const [iso, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  const at = new Date(iso ?? "");
  if (!id || Number.isNaN(at.getTime())) throw new ValidationError("Invalid cursor.");
  return { at, id };
}

/** Every id a page mentions, so each kind of name is one query. */
function collectIds(rows: Row[]) {
  const ids = {
    actors: new Set<string>(),
    users: new Set<string>(),
    sprints: new Set<string>(),
    labels: new Set<string>(),
    components: new Set<string>(),
    issues: new Set<string>(),
    deletedFiles: new Set<string>(),
  };
  const add = (set: Set<string>, value: unknown) => {
    const s = str(value);
    if (s) set.add(s);
  };
  for (const row of rows) {
    if (row.actorId) ids.actors.add(row.actorId);
    const before = asJson(row.beforeData);
    const after = asJson(row.afterData);
    switch (row.action) {
      case "ISSUE_ASSIGNEE_CHANGED":
        add(ids.users, before.assigneeId);
        add(ids.users, after.assigneeId);
        break;
      case "ISSUE_SPRINT_CHANGED":
        add(ids.sprints, before.sprintId);
        add(ids.sprints, after.sprintId);
        break;
      case "ISSUE_LABELS_SET":
        strings(after.labelIds).forEach((id) => ids.labels.add(id));
        break;
      case "ISSUE_COMPONENTS_SET":
        strings(after.componentIds).forEach((id) => ids.components.add(id));
        break;
      case "ISSUE_FIELDS_CHANGED":
        for (const key of ["epicId", "parentId"]) {
          add(ids.issues, before[key]);
          add(ids.issues, after[key]);
        }
        add(ids.users, before.reporterId);
        add(ids.users, after.reporterId);
        break;
      case "WORKLOG_DELETED":
        add(ids.users, after.removedFrom);
        break;
      case "ATTACHMENT_DELETED":
        ids.deletedFiles.add(row.entityId);
        break;
    }
  }
  return ids;
}

export const IssueActivityService = {
  /** 04_issues BR-13: anyone who can see the issue reads its history. */
  async list(
    actor: Actor,
    issueId: string,
    query: IssueActivityQuery,
  ): Promise<IssueActivityPageDto> {
    const { projectId } = await IssueService.assertVisible(actor, issueId);
    const actions = query.type === "all" ? ALL_ACTIONS : ACTIVITY_ACTIONS[query.type];
    const cursor = query.cursor ? decodeActivityCursor(query.cursor) : undefined;

    const fetched = await IssueActivityRepository.page(
      actor.organizationId,
      issueId,
      actions,
      query.limit,
      cursor,
    );
    const hasMore = fetched.length > query.limit;
    const rows: Row[] = hasMore ? fetched.slice(0, query.limit) : fetched;

    const ids = collectIds(rows);
    const org = actor.organizationId;
    const [people, rules, sprints, labels, components, issues, uploads] =
      await Promise.all([
        IssueActivityRepository.users(org, [...new Set([...ids.actors, ...ids.users])]),
        IssueActivityRepository.automationRules(org, [...ids.actors]),
        IssueActivityRepository.sprints(projectId, [...ids.sprints]),
        IssueActivityRepository.labels(org, [...ids.labels]),
        IssueActivityRepository.components(projectId, [...ids.components]),
        IssueActivityRepository.issues(projectId, [...ids.issues]),
        IssueActivityRepository.uploadNames(org, issueId, [...ids.deletedFiles]),
      ]);

    const personById = new Map(people.map((p) => [p.id, p]));
    const ruleById = new Map(rules.map((r) => [r.id, r]));
    const sprintName = new Map(sprints.map((s) => [s.id, s.name]));
    const labelName = new Map(labels.map((l) => [l.id, l.name]));
    const componentName = new Map(components.map((c) => [c.id, c.name]));
    const issueName = new Map(issues.map((i) => [i.id, `${i.key} ${i.title}`]));
    const uploadName = new Map(
      uploads.map((u) => [u.entityId, str(asJson(u.afterData).fileName)]),
    );

    const personName = (id: unknown) => {
      const s = str(id);
      return s ? (personById.get(s)?.name ?? "a removed user") : null;
    };
    const named = (map: Map<string, string>, gone: string) => (id: unknown) => {
      const s = str(id);
      return s ? (map.get(s) ?? gone) : null;
    };
    const sprint = named(sprintName, "a deleted sprint");
    const issue = named(issueName, "a deleted issue");

    const actorOf = (actorId: string | null): ActivityActorDto => {
      if (!actorId) return { kind: "SYSTEM", id: null, name: "EAGLES", avatarUrl: null };
      const rule = ruleById.get(actorId);
      if (rule)
        return { kind: "AUTOMATION", id: rule.id, name: rule.name, avatarUrl: null };
      const person = personById.get(actorId);
      return {
        kind: "USER",
        id: actorId,
        name: person?.name ?? "a removed user",
        avatarUrl: person?.avatarUrl ?? null,
      };
    };

    const changesOf = (row: Row): ActivityChangeDto[] => {
      const before = asJson(row.beforeData);
      const after = asJson(row.afterData);
      switch (row.action) {
        case "ISSUE_STATUS_CHANGED":
          return [{ field: "status", from: statusName(before), to: statusName(after) }];
        case "ISSUE_ASSIGNEE_CHANGED":
          return [
            {
              field: "assignee",
              from: personName(before.assigneeId),
              to: personName(after.assigneeId),
            },
          ];
        case "ISSUE_SPRINT_CHANGED":
          return [
            {
              field: "sprint",
              from: sprint(before.sprintId),
              to: sprint(after.sprintId),
            },
          ];
        case "ISSUE_LABELS_SET":
          return [
            {
              field: "labels",
              from: null,
              to:
                strings(after.labelIds)
                  .map((id) => labelName.get(id) ?? "a deleted label")
                  .join(", ") || null,
            },
          ];
        case "ISSUE_COMPONENTS_SET":
          return [
            {
              field: "components",
              from: null,
              to:
                strings(after.componentIds)
                  .map((id) => componentName.get(id) ?? "a deleted component")
                  .join(", ") || null,
            },
          ];
        case "ISSUE_FIELDS_CHANGED":
          // jsonb doesn't keep key order, so the order is fixed here.
          return Object.keys(after)
            .sort((a, b) => fieldRank(a) - fieldRank(b))
            .map((field) => {
              if (field === "description") return { field, from: null, to: null };
              if (field === "epicId")
                return {
                  field: "epic",
                  from: issue(before.epicId),
                  to: issue(after.epicId),
                };
              if (field === "parentId")
                return {
                  field: "parent",
                  from: issue(before.parentId),
                  to: issue(after.parentId),
                };
              if (field === "reporterId")
                return {
                  field: "reporter",
                  from: personName(before.reporterId),
                  to: personName(after.reporterId),
                };
              const show = (v: unknown) =>
                v === null || v === undefined ? null : String(v);
              return { field, from: show(before[field]), to: show(after[field]) };
            });
        case "WORKLOG_DELETED": {
          const from = personName(after.removedFrom);
          return from ? [{ field: "removedFrom", from, to: null }] : [];
        }
        // The item's text as it was when the change happened (41_checklists
        // BR-10), so the line survives later edits and deletes.
        case "CHECKLIST_ITEM_ADDED":
        case "CHECKLIST_ITEM_UPDATED":
        case "CHECKLIST_ITEM_CHECKED":
        case "CHECKLIST_ITEM_UNCHECKED":
        case "CHECKLIST_ITEM_DELETED":
        case "CHECKLIST_ITEM_RESTORED":
          return [{ field: "checklistItem", from: str(before.text), to: str(after.text) }];
        case "CHECKLIST_ITEM_CONVERTED":
          return [
            { field: "checklistItem", from: null, to: str(after.text) },
            { field: "subtask", from: null, to: str(after.subtaskKey) },
          ];
        default:
          return [];
      }
    };

    const items: IssueActivityDto[] = rows.map((row) => {
      const after = asJson(row.afterData);
      const isComment = row.action.startsWith("COMMENT_");
      const isFile = row.action.startsWith("ATTACHMENT_");
      return {
        id: row.id,
        action: row.action,
        category: CATEGORY_OF.get(row.action) ?? "other",
        at: row.createdAt.toISOString(),
        actor: actorOf(row.actorId),
        changes: changesOf(row),
        // A deleted comment has no page to link to (BR-13).
        commentId: isComment && row.action !== "COMMENT_DELETED" ? row.entityId : null,
        fileName: isFile
          ? (str(after.fileName) ?? uploadName.get(row.entityId) ?? null)
          : null,
        minutes: num(after.minutes) ?? num(after.estimateMinutes),
      };
    });

    const last = rows.at(-1);
    return { items, nextCursor: hasMore && last ? encodeActivityCursor(last) : null };
  },
};

// What one Activity line says, and which day it sits under (04_issues BR-13,
// ADR-0061, Stitch 10d). Pure, so the wording can be tested without a DOM.

import { relativeTime } from "@/shared/lib/relative-time";
import { formatDuration } from "@/features/time-tracking/lib/duration";
import { formatDue } from "@/features/issues/components/issue-list-parts";
import type {
  ActivityChangeDto,
  IssueActivityDto,
} from "@/features/issues/types/issue-activity.types";

export type ActivitySegment =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "status"; text: string }
  | { kind: "arrow" }
  | { kind: "file"; text: string; deleted: boolean };

export type ActivityIcon =
  | "status"
  | "comment"
  | "time"
  | "estimate"
  | "file"
  | "delete"
  | "created"
  | "edit"
  | "automation";

export interface ActivityLine {
  icon: ActivityIcon;
  segments: ActivitySegment[];
}

const text = (t: string): ActivitySegment => ({ kind: "text", text: t });
const strong = (t: string): ActivitySegment => ({ kind: "strong", text: t });

/** "HIGHEST" → "Highest", "IN_PROGRESS" → "In progress". */
function humanize(value: string): string {
  const words = value.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const DAY_VALUE = /^\d{4}-\d{2}-\d{2}$/;

/** A clause for one changed field, starting with its verb. */
function fieldClause(change: ActivityChangeDto, thisYear: number): ActivitySegment[] {
  const { field, from, to } = change;
  switch (field) {
    case "title":
      return from && to
        ? [text("changed the title from"), strong(from), text("to"), strong(to)]
        : [text("changed the title")];
    case "description":
      return [text("updated the description")];
    case "type":
    case "priority": {
      const name = field === "type" ? "type" : "priority";
      if (from && to)
        return [
          text(`changed the ${name} from`),
          strong(humanize(from)),
          text("to"),
          strong(humanize(to)),
        ];
      return to
        ? [text(`set the ${name} to`), strong(humanize(to))]
        : [text(`changed the ${name}`)];
    }
    case "dueDate":
    case "startDate": {
      const name = field === "dueDate" ? "due date" : "start date";
      const day = (v: string) => (DAY_VALUE.test(v) ? formatDue(v, thisYear) : v);
      if (to)
        return [
          text(from ? `moved the ${name} to` : `set the ${name} to`),
          strong(day(to)),
        ];
      return from ? [text(`removed the ${name}`)] : [text(`changed the ${name}`)];
    }
    case "storyPoints":
      if (to) return [text("set the story points to"), strong(to)];
      return [text(from ? "removed the story points" : "changed the story points")];
    case "epic":
      if (to)
        return [text(from ? "moved this to epic" : "added this to epic"), strong(to)];
      return from
        ? [text("removed this from epic"), strong(from)]
        : [text("changed the epic")];
    case "parent":
      if (to) return [text("changed the parent to"), strong(to)];
      return from
        ? [text("removed the parent"), strong(from)]
        : [text("changed the parent")];
    case "reporter":
      if (from && to)
        return [text("changed the reporter from"), strong(from), text("to"), strong(to)];
      return to ? [text("changed the reporter to"), strong(to)] : [text("changed the reporter")];
    default:
      return [text(`changed the ${humanize(field).toLowerCase()}`)];
  }
}

/** Clauses joined as "a, b and c", so one edit of three fields stays one line. */
function joinClauses(clauses: ActivitySegment[][]): ActivitySegment[] {
  return clauses.flatMap((clause, i) => {
    if (i === 0) return clause;
    return [text(i === clauses.length - 1 ? "and" : ","), ...clause];
  });
}

function changeOf(item: IssueActivityDto, field: string): ActivityChangeDto | undefined {
  return item.changes.find((c) => c.field === field);
}

/** One checklist change, by the item's text at the time (41_checklists BR-10). */
function checklistLine(item: IssueActivityDto): ActivityLine {
  const c = changeOf(item, "checklistItem");
  const was = c?.to ?? null;
  const named = (verb: string, fallback: string): ActivitySegment[] =>
    was ? [text(verb), strong(was)] : [text(fallback)];
  switch (item.action) {
    case "CHECKLIST_ITEM_ADDED":
      return { icon: "edit", segments: named("added checklist item", "added a checklist item") };
    case "CHECKLIST_ITEM_UPDATED":
      return {
        icon: "edit",
        segments:
          c?.from && c.to
            ? [text("changed checklist item"), strong(c.from), text("to"), strong(c.to)]
            : [text("edited a checklist item")],
      };
    case "CHECKLIST_ITEM_CHECKED":
      return { icon: "edit", segments: named("checked", "checked a checklist item") };
    case "CHECKLIST_ITEM_UNCHECKED":
      return { icon: "edit", segments: named("unchecked", "unchecked a checklist item") };
    case "CHECKLIST_ITEM_DELETED":
      return { icon: "delete", segments: named("deleted checklist item", "deleted a checklist item") };
    case "CHECKLIST_ITEM_RESTORED":
      return { icon: "edit", segments: named("restored checklist item", "restored a checklist item") };
    default: {
      const key = changeOf(item, "subtask")?.to;
      const segments: ActivitySegment[] = [
        ...named("turned", "turned a checklist item"),
        ...(key ? [text("into subtask"), strong(key)] : [text("into a subtask")]),
      ];
      return { icon: "created", segments };
    }
  }
}

function segmentsOf(item: IssueActivityDto, thisYear: number): ActivityLine {
  const minutes = item.minutes;
  switch (item.action) {
    case "ISSUE_CREATED":
      return { icon: "created", segments: [text("created this issue")] };

    case "ISSUE_STATUS_CHANGED": {
      const c = changeOf(item, "status");
      const segments: ActivitySegment[] =
        c?.from && c.to
          ? [
              text("changed status"),
              { kind: "status", text: c.from },
              { kind: "arrow" },
              { kind: "status", text: c.to },
            ]
          : c?.to
            ? [text("set status to"), { kind: "status", text: c.to }]
            : [text("changed status")];
      return { icon: "status", segments };
    }

    case "COMMENT_CREATED":
      return { icon: "comment", segments: [text("commented")] };
    case "COMMENT_UPDATED":
      return { icon: "comment", segments: [text("edited a comment")] };
    case "COMMENT_DELETED":
      return { icon: "delete", segments: [text("deleted a comment")] };

    case "ATTACHMENT_UPLOADED":
      return {
        icon: "file",
        segments: item.fileName
          ? [text("attached"), { kind: "file", text: item.fileName, deleted: false }]
          : [text("attached a file")],
      };
    case "ATTACHMENT_DELETED":
      return {
        icon: "delete",
        segments: item.fileName
          ? [
              text("deleted attachment"),
              { kind: "file", text: item.fileName, deleted: true },
            ]
          : [text("deleted an attachment")],
      };

    case "WORKLOG_CREATED":
      return {
        icon: "time",
        segments:
          minutes !== null
            ? [text("logged"), strong(formatDuration(minutes))]
            : [text("logged time")],
      };
    case "WORKLOG_UPDATED":
      return {
        icon: "time",
        segments:
          minutes !== null
            ? [text("changed a time log to"), strong(formatDuration(minutes))]
            : [text("edited a time log")],
      };
    case "WORKLOG_DELETED": {
      // Only a removal from someone else's log names its owner and size; the
      // author deleting their own records neither (work-log.service).
      const owner = changeOf(item, "removedFrom")?.from;
      const size = minutes !== null ? `${formatDuration(minutes)} ` : "";
      return {
        icon: "delete",
        segments: owner
          ? [text("removed"), strong(`${owner}'s`), text(`${size}log`)]
          : [text("removed a time log")],
      };
    }
    case "ISSUE_ESTIMATE_SET":
      return {
        icon: "estimate",
        segments:
          minutes !== null
            ? [text("set the estimate to"), strong(formatDuration(minutes))]
            : [text("cleared the estimate")],
      };

    case "ISSUE_ASSIGNEE_CHANGED": {
      const c = changeOf(item, "assignee");
      const segments: ActivitySegment[] =
        c?.from && c.to
          ? [text("changed the assignee from"), strong(c.from), text("to"), strong(c.to)]
          : c?.to
            ? [text("assigned this to"), strong(c.to)]
            : c?.from
              ? [text("unassigned"), strong(c.from)]
              : [text("changed the assignee")];
      return { icon: "edit", segments };
    }
    case "ISSUE_SPRINT_CHANGED": {
      const c = changeOf(item, "sprint");
      const segments: ActivitySegment[] =
        c?.from && c.to
          ? [text("moved this from"), strong(c.from), text("to"), strong(c.to)]
          : c?.to
            ? [text("added this to"), strong(c.to)]
            : c?.from
              ? [text("removed this from"), strong(c.from)]
              : [text("changed the sprint")];
      return { icon: "edit", segments };
    }
    case "ISSUE_LABELS_SET":
    case "ISSUE_COMPONENTS_SET": {
      const name = item.action === "ISSUE_LABELS_SET" ? "labels" : "components";
      const to = changeOf(item, name)?.to;
      return {
        icon: "edit",
        segments: to
          ? [text(`set the ${name} to`), strong(to)]
          : [text(`removed all ${name}`)],
      };
    }
    case "CHECKLIST_ITEM_ADDED":
    case "CHECKLIST_ITEM_UPDATED":
    case "CHECKLIST_ITEM_CHECKED":
    case "CHECKLIST_ITEM_UNCHECKED":
    case "CHECKLIST_ITEM_DELETED":
    case "CHECKLIST_ITEM_RESTORED":
    case "CHECKLIST_ITEM_CONVERTED":
      return checklistLine(item);
    case "ISSUE_FIELDS_CHANGED": {
      const clauses = item.changes.map((c) => fieldClause(c, thisYear));
      return {
        icon: "edit",
        segments: clauses.length > 0 ? joinClauses(clauses) : [text("edited this issue")],
      };
    }
    default:
      return { icon: "edit", segments: [text("updated this issue")] };
  }
}

/**
 * The line after the actor's name. An automation's line wears the bolt
 * whatever it did, so a rule's change never passes for a person's.
 */
export function describeActivity(
  item: IssueActivityDto,
  now: Date = new Date(),
): ActivityLine {
  const line = segmentsOf(item, now.getFullYear());
  return item.actor.kind === "AUTOMATION" && line.icon !== "delete"
    ? { ...line, icon: "automation" }
    : line;
}

/** The line as plain words, for tests and screen-reader labels. */
export function activityText(segments: ActivitySegment[]): string {
  return segments
    .map((s) => (s.kind === "arrow" ? "→" : s.text))
    .join(" ")
    .replace(/ ,/g, ",");
}

// ─── Days and times, in the reader's local zone ─────────────────────────────

const localDayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const SAME_YEAR_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});
const OTHER_YEAR_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const CLOCK = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function shortDay(d: Date, now: Date): string {
  return (d.getFullYear() === now.getFullYear() ? SAME_YEAR_DAY : OTHER_YEAR_DAY).format(
    d,
  );
}

/** "Today", "Yesterday", "Nov 14", or "Nov 14, 2025" outside this year. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const key = localDayKey(d);
  if (key === localDayKey(now)) return "Today";
  if (key === localDayKey(yesterday)) return "Yesterday";
  return shortDay(d, now);
}

/** "2h ago" today; "Nov 16, 16:02" before that. */
export function activityTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (localDayKey(d) === localDayKey(now)) return relativeTime(iso, now.getTime());
  return `${shortDay(d, now)}, ${CLOCK.format(d)}`;
}

export interface ActivityDay {
  key: string;
  label: string;
  items: IssueActivityDto[];
}

/**
 * Consecutive events of one local day, in the order given. The server sends
 * newest first, and a page appended later can continue the last day.
 */
export function groupByDay(
  items: IssueActivityDto[],
  now: Date = new Date(),
): ActivityDay[] {
  const days: ActivityDay[] = [];
  for (const item of items) {
    const key = localDayKey(new Date(item.at));
    const last = days.at(-1);
    if (last?.key === key) last.items.push(item);
    else days.push({ key, label: dayLabel(item.at, now), items: [item] });
  }
  return days;
}

import { describe, expect, it } from "vitest";
import type {
  ActivityActorDto,
  ActivityChangeDto,
  IssueActivityDto,
} from "@/features/issues/types/issue-activity.types";
import {
  activityText,
  activityTime,
  dayLabel,
  describeActivity,
  groupByDay,
} from "./activity-text";

// Local-time constructors, so the day boundaries hold in any zone the suite runs in.
const NOW = new Date(2026, 10, 17, 14, 0);
const at = (month: number, day: number, hour = 10, minute = 0) =>
  new Date(2026, month, day, hour, minute).toISOString();

const PRIYA: ActivityActorDto = {
  kind: "USER",
  id: "u1",
  name: "Priya Sharma",
  avatarUrl: null,
};
const RULE: ActivityActorDto = {
  kind: "AUTOMATION",
  id: "r1",
  name: "Move to In Progress when branch is linked",
  avatarUrl: null,
};

function event(
  action: string,
  extra: Partial<IssueActivityDto> & { changes?: ActivityChangeDto[] } = {},
): IssueActivityDto {
  return {
    id: `${action}-${extra.at ?? "x"}`,
    action,
    category: "other",
    at: at(10, 17, 12),
    actor: PRIYA,
    changes: [],
    commentId: null,
    fileName: null,
    minutes: null,
    ...extra,
  };
}

const say = (item: IssueActivityDto) =>
  activityText(describeActivity(item, NOW).segments);

describe("describeActivity", () => {
  it("shows a status change as two chips and an arrow", () => {
    const line = describeActivity(
      event("ISSUE_STATUS_CHANGED", {
        changes: [{ field: "status", from: "To Do", to: "In Progress" }],
      }),
      NOW,
    );
    expect(line.icon).toBe("status");
    expect(line.segments).toEqual([
      { kind: "text", text: "changed status" },
      { kind: "status", text: "To Do" },
      { kind: "arrow" },
      { kind: "status", text: "In Progress" },
    ]);
    expect(activityText(line.segments)).toBe("changed status To Do → In Progress");
  });

  it("gives an automation the bolt whatever it changed", () => {
    const line = describeActivity(
      event("ISSUE_STATUS_CHANGED", {
        actor: RULE,
        changes: [{ field: "status", from: "In Review", to: "In Progress" }],
      }),
      NOW,
    );
    expect(line.icon).toBe("automation");
  });

  it("words comments without quoting them", () => {
    expect(say(event("COMMENT_CREATED", { commentId: "c1" }))).toBe("commented");
    expect(say(event("COMMENT_UPDATED", { commentId: "c1" }))).toBe("edited a comment");
    const deleted = describeActivity(event("COMMENT_DELETED"), NOW);
    expect(activityText(deleted.segments)).toBe("deleted a comment");
    expect(deleted.icon).toBe("delete");
  });

  it("names files, struck through once deleted", () => {
    const up = describeActivity(
      event("ATTACHMENT_UPLOADED", { fileName: "har.log" }),
      NOW,
    );
    expect(up.icon).toBe("file");
    expect(up.segments.at(-1)).toEqual({ kind: "file", text: "har.log", deleted: false });
    const gone = describeActivity(
      event("ATTACHMENT_DELETED", { fileName: "old-trace.txt" }),
      NOW,
    );
    expect(gone.icon).toBe("delete");
    expect(gone.segments.at(-1)).toEqual({
      kind: "file",
      text: "old-trace.txt",
      deleted: true,
    });
    expect(say(event("ATTACHMENT_DELETED"))).toBe("deleted an attachment");
  });

  it("words time and the estimate", () => {
    expect(say(event("WORKLOG_CREATED", { minutes: 75 }))).toBe("logged 1h 15m");
    expect(say(event("WORKLOG_UPDATED", { minutes: 120 }))).toBe(
      "changed a time log to 2h",
    );
    expect(say(event("ISSUE_ESTIMATE_SET", { minutes: 480 }))).toBe(
      "set the estimate to 8h",
    );
    expect(say(event("ISSUE_ESTIMATE_SET"))).toBe("cleared the estimate");
    expect(describeActivity(event("ISSUE_ESTIMATE_SET", { minutes: 60 }), NOW).icon).toBe(
      "estimate",
    );
  });

  it("names the owner only when someone else's log was removed", () => {
    expect(
      say(
        event("WORKLOG_DELETED", {
          minutes: 60,
          changes: [{ field: "removedFrom", from: "Priya Sharma", to: null }],
        }),
      ),
    ).toBe("removed Priya Sharma's 1h log");
    expect(say(event("WORKLOG_DELETED"))).toBe("removed a time log");
  });

  it("joins several field edits into one sentence", () => {
    expect(
      say(
        event("ISSUE_FIELDS_CHANGED", {
          changes: [
            { field: "title", from: "A", to: "B" },
            { field: "description", from: null, to: null },
            { field: "priority", from: "HIGH", to: "HIGHEST" },
          ],
        }),
      ),
    ).toBe(
      "changed the title from A to B, updated the description and changed the priority from High to Highest",
    );
  });

  it("reads dates as days, not instants", () => {
    expect(
      say(
        event("ISSUE_FIELDS_CHANGED", {
          changes: [{ field: "dueDate", from: "2026-11-10", to: "2026-11-12" }],
        }),
      ),
    ).toBe("moved the due date to Nov 12");
    expect(
      say(
        event("ISSUE_FIELDS_CHANGED", {
          changes: [{ field: "startDate", from: null, to: "2027-01-04" }],
        }),
      ),
    ).toBe("set the start date to Jan 4, 2027");
    expect(
      say(
        event("ISSUE_FIELDS_CHANGED", {
          changes: [{ field: "dueDate", from: "2026-11-10", to: null }],
        }),
      ),
    ).toBe("removed the due date");
  });

  it("words epic, parent, assignee, sprint, labels and creation", () => {
    expect(
      say(
        event("ISSUE_FIELDS_CHANGED", {
          changes: [{ field: "epic", from: null, to: "PL-1 SSO revamp" }],
        }),
      ),
    ).toBe("added this to epic PL-1 SSO revamp");
    expect(
      say(
        event("ISSUE_FIELDS_CHANGED", {
          changes: [{ field: "parent", from: "PL-2 A", to: "PL-3 B" }],
        }),
      ),
    ).toBe("changed the parent to PL-3 B");
    expect(
      say(
        event("ISSUE_FIELDS_CHANGED", {
          changes: [{ field: "reporter", from: "Arin Yadav", to: "Maya Rao" }],
        }),
      ),
    ).toBe("changed the reporter from Arin Yadav to Maya Rao");
    expect(
      say(
        event("ISSUE_ASSIGNEE_CHANGED", {
          changes: [{ field: "assignee", from: null, to: "Arin Yadav" }],
        }),
      ),
    ).toBe("assigned this to Arin Yadav");
    expect(
      say(
        event("ISSUE_ASSIGNEE_CHANGED", {
          changes: [{ field: "assignee", from: "Arin Yadav", to: null }],
        }),
      ),
    ).toBe("unassigned Arin Yadav");
    expect(
      say(
        event("ISSUE_SPRINT_CHANGED", {
          changes: [{ field: "sprint", from: "Sprint 23", to: "Sprint 24" }],
        }),
      ),
    ).toBe("moved this from Sprint 23 to Sprint 24");
    expect(
      say(
        event("ISSUE_LABELS_SET", {
          changes: [{ field: "labels", from: null, to: "auth, safari" }],
        }),
      ),
    ).toBe("set the labels to auth, safari");
    expect(
      say(
        event("ISSUE_COMPONENTS_SET", {
          changes: [{ field: "components", from: null, to: null }],
        }),
      ),
    ).toBe("removed all components");
    expect(say(event("ISSUE_CREATED"))).toBe("created this issue");
  });
});

describe("days and times", () => {
  it("labels today, yesterday, then the date", () => {
    expect(dayLabel(at(10, 17, 9), NOW)).toBe("Today");
    expect(dayLabel(at(10, 16, 23, 59), NOW)).toBe("Yesterday");
    expect(dayLabel(at(10, 14), NOW)).toBe("Nov 14");
    expect(dayLabel(new Date(2025, 10, 14).toISOString(), NOW)).toBe("Nov 14, 2025");
  });

  it("is relative today and a clock time before", () => {
    expect(activityTime(at(10, 17, 12), NOW)).toBe("2h ago");
    expect(activityTime(at(10, 16, 16, 2), NOW)).toBe("Nov 16, 16:02");
    expect(activityTime(at(10, 3, 9, 5), NOW)).toBe("Nov 3, 09:05");
  });

  it("groups consecutive events by local day, keeping their order", () => {
    const items = [
      event("COMMENT_CREATED", { at: at(10, 17, 13) }),
      event("WORKLOG_CREATED", { at: at(10, 17, 8) }),
      event("ISSUE_ESTIMATE_SET", { at: at(10, 16, 10) }),
      event("ISSUE_CREATED", { at: at(10, 3, 10) }),
    ];
    const days = groupByDay(items, NOW);
    expect(days.map((d) => d.label)).toEqual(["Today", "Yesterday", "Nov 3"]);
    expect(days[0]!.items.map((i) => i.action)).toEqual([
      "COMMENT_CREATED",
      "WORKLOG_CREATED",
    ]);
    expect(groupByDay([], NOW)).toEqual([]);
  });
});

describe("checklist lines (41_checklists BR-10)", () => {
  const item = (text: string | null, from: string | null = null) => [
    { field: "checklistItem", from, to: text },
  ];
  const line = (e: IssueActivityDto) => activityText(describeActivity(e, NOW).segments);

  it("reads each change with the item's text", () => {
    expect(line(event("CHECKLIST_ITEM_ADDED", { changes: item("Write tests") }))).toBe(
      "added checklist item Write tests",
    );
    expect(line(event("CHECKLIST_ITEM_CHECKED", { changes: item("Write tests") }))).toBe(
      "checked Write tests",
    );
    expect(line(event("CHECKLIST_ITEM_UNCHECKED", { changes: item("Write tests") }))).toBe(
      "unchecked Write tests",
    );
    expect(
      line(event("CHECKLIST_ITEM_UPDATED", { changes: item("Write unit tests", "Write tests") })),
    ).toBe("changed checklist item Write tests to Write unit tests");
    expect(line(event("CHECKLIST_ITEM_RESTORED", { changes: item("Write tests") }))).toBe(
      "restored checklist item Write tests",
    );
    expect(
      line(
        event("CHECKLIST_ITEM_CONVERTED", {
          changes: [...item("Ping security"), { field: "subtask", from: null, to: "VWP-9" }],
        }),
      ),
    ).toBe("turned Ping security into subtask VWP-9");
  });

  it("marks a delete with the delete icon, and survives a row with no text", () => {
    const deleted = describeActivity(
      event("CHECKLIST_ITEM_DELETED", { changes: item("Write tests") }),
      NOW,
    );
    expect(deleted.icon).toBe("delete");
    expect(activityText(deleted.segments)).toBe("deleted checklist item Write tests");
    expect(line(event("CHECKLIST_ITEM_CHECKED"))).toBe("checked a checklist item");
  });
});

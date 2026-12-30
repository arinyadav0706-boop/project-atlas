import { describe, expect, it } from "vitest";
import {
  allowedMovesOf,
  allowedStatuses,
  applyRowEdit,
  mergeSaved,
  rowEditIsNoop,
  rowEditProblem,
  rowEditRequest,
} from "./row-edit";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";

const status = (id: string, category: WorkflowStatusDto["category"]): WorkflowStatusDto => ({
  id,
  name: id,
  category,
  color: "slate",
  position: 0,
  isDefault: false,
});
const TODO = status("todo", "TODO");
const DOING = status("doing", "IN_PROGRESS");
const DONE = status("done", "DONE");

const item: IssueListItemDto = {
  id: "i1",
  projectId: "p1",
  key: "VWP-1",
  type: "TASK",
  title: "Write it",
  status: "TODO",
  workflowStatus: TODO,
  priority: "MEDIUM",
  assignee: null,
  storyPoints: null,
  updatedAt: "2026-12-01T00:00:00.000Z",
  dueDate: "2026-12-10T00:00:00.000Z",
  dueOverdue: true,
  startDate: "2026-12-05",
  version: 3,
};
const NOW = new Date("2026-12-16T09:00:00.000Z");
const members = [{ userId: "u1", name: "Asha Rao", avatarUrl: null }];

describe("allowedStatuses (30_workflow BR-6)", () => {
  it("offers every status when the project doesn't enforce transitions", () => {
    expect(allowedStatuses("todo", [TODO, DOING, DONE], null)).toEqual([TODO, DOING, DONE]);
  });

  it("offers the current status and its allowed moves, in workflow order", () => {
    expect(allowedStatuses("todo", [TODO, DOING, DONE], { todo: ["doing"], doing: ["done"] })).toEqual([TODO, DOING]);
  });
});

describe("allowedMovesOf (30_workflow BR-6, BR-10)", () => {
  it("is null when the project doesn't enforce transitions", () => {
    expect(
      allowedMovesOf({ statuses: [TODO, DOING], transitions: [{ fromStatusId: "todo", toStatusId: "doing" }], enforceTransitions: false }),
    ).toBeNull();
  });

  it("lists each status's moves, and none for a status with no transitions", () => {
    expect(
      allowedMovesOf({
        statuses: [TODO, DOING, DONE],
        transitions: [
          { fromStatusId: "todo", toStatusId: "doing" },
          { fromStatusId: "doing", toStatusId: "done" },
          { fromStatusId: "doing", toStatusId: "todo" },
          // A transition from a status that's gone is ignored, not a crash.
          { fromStatusId: "gone", toStatusId: "todo" },
        ],
        enforceTransitions: true,
      }),
    ).toEqual({ todo: ["doing"], doing: ["done", "todo"], done: [] });
  });
});

describe("applyRowEdit (04_issues BR-21)", () => {
  it("moves the category with the status, and a done issue is no longer overdue", () => {
    const next = applyRowEdit(item, { field: "status", to: DONE }, members, NOW);
    expect(next).toMatchObject({ status: "DONE", workflowStatus: DONE, dueOverdue: false });
  });

  it("draws the picked member, and clears to unassigned", () => {
    expect(applyRowEdit(item, { field: "assignee", assigneeId: "u1" }, members, NOW).assignee).toEqual({
      id: "u1",
      name: "Asha Rao",
      avatarUrl: null,
    });
    expect(applyRowEdit({ ...item, assignee: { id: "u1", name: "A", avatarUrl: null } }, { field: "assignee", assigneeId: null }, members, NOW).assignee).toBeNull();
  });

  it("re-judges overdue from the new due day", () => {
    expect(applyRowEdit(item, { field: "dueDate", day: "2026-12-16" }, members, NOW)).toMatchObject({
      dueDate: "2026-12-16",
      dueOverdue: false,
    });
    expect(applyRowEdit(item, { field: "dueDate", day: null }, members, NOW).dueOverdue).toBe(false);
  });
});

describe("rowEditRequest", () => {
  it("sends the issue page's own writes, each with the row's version", () => {
    expect(rowEditRequest(item, { field: "status", to: DOING })).toEqual({
      path: "/api/issues/i1/transition",
      method: "POST",
      body: { statusId: "doing", expectedVersion: 3 },
    });
    expect(rowEditRequest(item, { field: "priority", priority: "HIGH" })).toEqual({
      path: "/api/issues/i1",
      method: "PATCH",
      body: { priority: "HIGH", expectedVersion: 3 },
    });
    expect(rowEditRequest(item, { field: "assignee", assigneeId: null }).body).toEqual({ assigneeId: null, expectedVersion: 3 });
    expect(rowEditRequest(item, { field: "dueDate", day: "2026-12-20" })).toEqual({
      path: "/api/issues/i1/schedule",
      method: "PATCH",
      body: { dueDate: "2026-12-20", expectedVersion: 3 },
    });
  });
});

describe("rowEditProblem and rowEditIsNoop", () => {
  it("refuses a due day before the start, as the issue page does", () => {
    expect(rowEditProblem(item, { field: "dueDate", day: "2026-12-01" })).toMatch(/start date/);
    expect(rowEditProblem(item, { field: "dueDate", day: "2026-12-05" })).toBeNull();
  });

  it("sends nothing for a pick that changes nothing", () => {
    expect(rowEditIsNoop(item, { field: "status", to: TODO })).toBe(true);
    expect(rowEditIsNoop(item, { field: "assignee", assigneeId: null })).toBe(true);
    expect(rowEditIsNoop(item, { field: "priority", priority: "MEDIUM" })).toBe(true);
    expect(rowEditIsNoop(item, { field: "dueDate", day: "2026-12-10" })).toBe(true);
    expect(rowEditIsNoop(item, { field: "dueDate", day: "2026-12-11" })).toBe(false);
  });
});

describe("mergeSaved", () => {
  it("takes the server's version and values over the optimistic row", () => {
    const optimistic = applyRowEdit(item, { field: "priority", priority: "HIGH" }, members, NOW);
    const merged = mergeSaved(optimistic, { version: 4, priority: "HIGH", updatedAt: "2026-12-16T09:00:01.000Z" }, NOW);
    expect(merged).toMatchObject({ version: 4, priority: "HIGH", updatedAt: "2026-12-16T09:00:01.000Z", dueOverdue: true });
  });

  it("reads a schedule response's plain day as that day", () => {
    const merged = mergeSaved(item, { version: 4, dueDate: "2026-12-16", startDate: "2026-12-05" }, NOW);
    expect(merged).toMatchObject({ version: 4, dueDate: "2026-12-16", dueOverdue: false });
  });
});

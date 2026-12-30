import { isOverdue } from "@/shared/lib/day";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type { IssueListItemDto, IssuePriorityDto } from "@/features/issues/types/issue.types";

// Inline edit on the Issues list (04_issues BR-21). Pure, so the optimistic
// row, the request it sends and what the menu offers are each one tested
// function rather than three inline closures in a component.

export type RowEdit =
  | { field: "status"; to: WorkflowStatusDto }
  | { field: "assignee"; assigneeId: string | null }
  | { field: "priority"; priority: IssuePriorityDto }
  | { field: "dueDate"; day: string | null };

export interface RowMember {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

/**
 * The statuses the menu offers: the current one, then every move the workflow
 * allows from it (30_workflow BR-6). `allowedMoves` null means the project
 * doesn't enforce transitions, so every status is a move.
 */
export function allowedStatuses(
  currentId: string,
  statuses: readonly WorkflowStatusDto[],
  allowedMoves: Record<string, string[]> | null,
): WorkflowStatusDto[] {
  if (!allowedMoves) return [...statuses];
  const next = new Set(allowedMoves[currentId] ?? []);
  return statuses.filter((s) => s.id === currentId || next.has(s.id));
}

/**
 * From each status to the statuses it may move to, as the status menu reads
 * it; null when the project doesn't enforce transitions (30_workflow BR-10).
 */
export function allowedMovesOf(workflow: {
  statuses: readonly { id: string }[];
  transitions: readonly { fromStatusId: string; toStatusId: string }[];
  enforceTransitions: boolean;
}): Record<string, string[]> | null {
  if (!workflow.enforceTransitions) return null;
  const moves: Record<string, string[]> = Object.fromEntries(workflow.statuses.map((s) => [s.id, [] as string[]]));
  for (const t of workflow.transitions) moves[t.fromStatusId]?.push(t.toStatusId);
  return moves;
}

/** The row as it will look once the write lands, drawn before it does. */
export function applyRowEdit(
  item: IssueListItemDto,
  edit: RowEdit,
  members: readonly RowMember[],
  today: Date,
): IssueListItemDto {
  switch (edit.field) {
    case "status":
      return {
        ...item,
        status: edit.to.category,
        workflowStatus: edit.to,
        dueOverdue: isOverdue(dueOf(item.dueDate), edit.to.category === "DONE", today),
      };
    case "assignee": {
      if (edit.assigneeId === null) return { ...item, assignee: null };
      const member = members.find((m) => m.userId === edit.assigneeId);
      return {
        ...item,
        assignee: member
          ? { id: member.userId, name: member.name, avatarUrl: member.avatarUrl }
          : item.assignee,
      };
    }
    case "priority":
      return { ...item, priority: edit.priority };
    case "dueDate":
      return {
        ...item,
        dueDate: edit.day,
        dueOverdue: isOverdue(dueOf(edit.day), item.status === "DONE", today),
      };
  }
}

/**
 * The same write the issue page makes for this field, version-checked
 * (ADR-0011): a transition for status, the schedule endpoint for the due date
 * (28_timeline BR-11), the issue PATCH for the rest. RBAC and the workflow are
 * the server's to enforce; nothing here decides who may.
 */
export function rowEditRequest(
  item: IssueListItemDto,
  edit: RowEdit,
): { path: string; method: "PATCH" | "POST"; body: Record<string, unknown> } {
  const expectedVersion = item.version;
  switch (edit.field) {
    case "status":
      return {
        path: `/api/issues/${item.id}/transition`,
        method: "POST",
        body: { statusId: edit.to.id, expectedVersion },
      };
    case "assignee":
      return { path: `/api/issues/${item.id}`, method: "PATCH", body: { assigneeId: edit.assigneeId, expectedVersion } };
    case "priority":
      return { path: `/api/issues/${item.id}`, method: "PATCH", body: { priority: edit.priority, expectedVersion } };
    case "dueDate":
      return {
        path: `/api/issues/${item.id}/schedule`,
        method: "PATCH",
        body: { dueDate: edit.day, expectedVersion },
      };
  }
}

/**
 * Why an edit can't be sent, or null. The schedule endpoint refuses a due date
 * before the start too; saying so here names the problem without a round trip.
 */
export function rowEditProblem(item: IssueListItemDto, edit: RowEdit): string | null {
  if (edit.field === "dueDate" && edit.day && item.startDate && item.startDate > edit.day) {
    return "The start date can't be after the due date.";
  }
  return null;
}

/** True when the edit changes nothing, so no request is sent. */
export function rowEditIsNoop(item: IssueListItemDto, edit: RowEdit): boolean {
  switch (edit.field) {
    case "status":
      return item.workflowStatus?.id === edit.to.id;
    case "assignee":
      return (item.assignee?.id ?? null) === edit.assigneeId;
    case "priority":
      return item.priority === edit.priority;
    case "dueDate":
      return (item.dueDate?.slice(0, 10) ?? null) === edit.day;
  }
}

/** The saved values merged back over the row: the server's word is final. */
export function mergeSaved(
  item: IssueListItemDto,
  saved: Partial<IssueListItemDto> & { version: number },
  today: Date,
): IssueListItemDto {
  const next: IssueListItemDto = { ...item, version: saved.version };
  if (saved.status) next.status = saved.status;
  if (saved.workflowStatus) next.workflowStatus = saved.workflowStatus;
  if (saved.priority) next.priority = saved.priority;
  if (saved.assignee !== undefined) next.assignee = saved.assignee;
  if (saved.dueDate !== undefined) next.dueDate = saved.dueDate;
  if (saved.startDate !== undefined) next.startDate = saved.startDate;
  if (saved.updatedAt) next.updatedAt = saved.updatedAt;
  next.dueOverdue = isOverdue(dueOf(next.dueDate), next.status === "DONE", today);
  return next;
}

function dueOf(value: string | null | undefined): Date | null {
  return value ? new Date(value.length === 10 ? `${value}T00:00:00Z` : value) : null;
}

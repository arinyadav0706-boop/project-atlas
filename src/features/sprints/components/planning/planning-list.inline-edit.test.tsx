// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createPortal } from "react-dom";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { DndContext, KeyboardSensor, useSensor, useSensors } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type { GroupState } from "@/features/issues/components/issue-group";

// FILT-15: the Backlog's rows (Stitch 08) edit in place, gated by the
// project's answer, rolled back on refusal, and a press on a cell or inside
// its menu never starts a drag.

const apiRequest = vi.fn();
const toastError = vi.fn();
vi.mock("@/shared/lib/api-client", () => ({ apiRequest: (...args: unknown[]) => apiRequest(...args) }));
vi.mock("@/shared/lib/toast", () => ({ toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a) } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/projects/p1/backlog",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const { PlanningList, pressIsCells } = await import("./planning-list");
const { RowEditingProvider } = await import("@/features/issues/components/issue-row-cells");
const { useRowEdits } = await import("@/features/issues/hooks/use-row-edits");

afterEach(() => {
  cleanup();
  apiRequest.mockReset();
  toastError.mockReset();
});

const status = (id: string, name: string, category: WorkflowStatusDto["category"]): WorkflowStatusDto => ({
  id,
  name,
  category,
  color: "slate",
  position: 0,
  isDefault: false,
});
const TODO = status("todo", "To Do", "TODO");
const DOING = status("doing", "In Progress", "IN_PROGRESS");

const ITEM: IssueListItemDto = {
  id: "i1",
  projectId: "p1",
  key: "VWP-1",
  type: "TASK",
  title: "Groom it",
  status: "TODO",
  workflowStatus: TODO,
  priority: "MEDIUM",
  assignee: null,
  storyPoints: null,
  updatedAt: "2026-12-01T00:00:00.000Z",
  dueDate: "2026-12-10T00:00:00.000Z",
  dueOverdue: false,
  startDate: null,
  version: 2,
};

const MEMBERS = [{ userId: "u1", name: "Asha Rao", avatarUrl: null }];

function Backlog({ canEdit, onDragStart = () => {} }: { canEdit: boolean; onDragStart?: () => void }) {
  const [state, setState] = useState<GroupState>({
    total: 1,
    items: [ITEM],
    nextCursor: null,
    pageStart: 0,
    pageSize: 25,
    cursors: [null],
    loading: false,
  });
  const generation = useRef(0);
  const replaceItem = useCallback(
    (id: string, next: (item: IssueListItemDto) => IssueListItemDto) =>
      setState((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? next(i) : i)) })),
    [],
  );
  const membersOf = useCallback(() => MEMBERS, []);
  const edits = useRowEdits({ replaceItem, membersOf, generation });
  const sensors = useSensors(useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  return (
    <RowEditingProvider
      value={{
        canEdit: () => canEdit,
        optionsFor: () => ({ statuses: [TODO, DOING], allowedMoves: null, members: MEMBERS }),
        pending: edits.pending,
        onEdit: (item, edit) => void edits.onEdit(item, edit),
        showStart: false,
      }}
    >
      <DndContext id="t" sensors={sensors} onDragStart={onDragStart}>
        <PlanningList
          listId="backlog"
          state={state}
          draggable={canEdit}
          selectable={canEdit}
          selected={new Set()}
          onSelect={() => {}}
          canCreate={false}
          onCreate={() => {}}
          onShowMore={() => {}}
          onPage={() => {}}
          onPageSize={() => {}}
          empty="Empty"
          thisYear={2026}
        />
      </DndContext>
    </RowEditingProvider>
  );
}

describe("Backlog inline edit — who may edit (FILT-15)", () => {
  it("draws the four cells as controls for a member", () => {
    render(<Backlog canEdit />);
    for (const name of ["VWP-1 status: To Do", "VWP-1 priority: medium", "VWP-1 assignee: unassigned", "VWP-1 due date: 2026-12-10"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
  });

  it("draws values for a viewer", () => {
    render(<Backlog canEdit={false} />);
    expect(screen.queryByRole("button", { name: /^VWP-1 / })).toBeNull();
    expect(screen.getByText("To Do")).toBeTruthy();
    expect(screen.getByText("Dec 10")).toBeTruthy();
  });
});

describe("Backlog inline edit — the write (FILT-15)", () => {
  it("changes the status at once, and puts it back with a toast when refused", async () => {
    const user = userEvent.setup();
    apiRequest.mockRejectedValue(new Error("This issue was changed by someone else."));
    render(<Backlog canEdit />);
    await user.click(screen.getByRole("button", { name: "VWP-1 status: To Do" }));
    await user.click(screen.getByRole("menuitem", { name: /In Progress/ }));
    expect(apiRequest).toHaveBeenCalledWith("/api/issues/i1/transition", {
      method: "POST",
      body: { statusId: "doing", expectedVersion: 2 },
    });
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("This issue was changed by someone else."));
    expect(screen.getByRole("button", { name: "VWP-1 status: To Do" })).toBeTruthy();
  });
});

describe("Backlog inline edit and drag (FILT-15)", () => {
  it("starts a keyboard drag from the row, but not from a cell", () => {
    const onDragStart = vi.fn();
    render(<Backlog canEdit onDragStart={onDragStart} />);
    // The due date's own button: a plain button, so nothing else stops the key.
    fireEvent.keyDown(screen.getByRole("button", { name: "VWP-1 due date: 2026-12-10" }), { code: "Space", key: " " });
    expect(onDragStart).not.toHaveBeenCalled();

    const row = screen.getByRole("listitem");
    fireEvent.keyDown(row, { code: "Space", key: " " });
    expect(onDragStart).toHaveBeenCalledTimes(1);
  });

  it("treats a press on a cell, or inside a menu portalled out of the row, as the cell's", () => {
    const seen: boolean[] = [];
    render(
      <div data-testid="row" onPointerDown={(e) => seen.push(pressIsCells(e))}>
        <span>VWP-1</span>
        <span data-row-edit="">
          <button type="button">cell</button>
        </span>
        {createPortal(<button type="button">menu item</button>, document.body)}
      </div>,
    );
    fireEvent.pointerDown(screen.getByText("VWP-1"));
    fireEvent.pointerDown(screen.getByText("cell"));
    fireEvent.pointerDown(screen.getByText("menu item"));
    expect(seen).toEqual([false, true, true]);
  });

  it("draws the dragged card without controls", async () => {
    const { DragRow } = await import("./planning-list");
    render(
      <RowEditingProvider
        value={{
          canEdit: () => true,
          optionsFor: () => null,
          pending: new Set(),
          onEdit: () => {},
          showStart: false,
        }}
      >
        <DragRow item={ITEM} thisYear={2026} />
      </RowEditingProvider>,
    );
    expect(screen.queryByRole("button", { name: /^VWP-1 / })).toBeNull();
  });
});

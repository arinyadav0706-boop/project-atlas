// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCallback, useRef, useState, type ReactNode } from "react";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type { CrossProjectIssueDto } from "@/features/saved-views/types/saved-view.types";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type { RowOptions } from "@/features/issues/components/issue-row-cells";

// FILT-15: the cross-project table (Stitch 13) edits in place, row by row.
// A row edits only if the server didn't mark it read-only (a VIEWER's, a
// non-member's); each row's menus are its own project's; a refused write puts
// the row back and says why.

const apiRequest = vi.fn();
const toastError = vi.fn();
vi.mock("@/shared/lib/api-client", () => ({ apiRequest: (...args: unknown[]) => apiRequest(...args) }));
vi.mock("@/shared/lib/toast", () => ({ toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a) } }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const { IssueTable } = await import("./issue-table");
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
const A_TODO = status("a-todo", "Open", "TODO");
const A_DOING = status("a-doing", "Building", "IN_PROGRESS");
const A_DONE = status("a-done", "Shipped", "DONE");

function row(over: Partial<CrossProjectIssueDto>): CrossProjectIssueDto {
  return {
    id: "i1",
    projectId: "pa",
    projectKey: "AAA",
    projectName: "Alpha",
    key: "AAA-1",
    type: "TASK",
    title: "Alpha task",
    status: "TODO",
    workflowStatus: A_TODO,
    priority: "MEDIUM",
    assignee: null,
    storyPoints: null,
    updatedAt: "2026-12-01T00:00:00.000Z",
    createdAt: "2026-12-01T00:00:00.000Z",
    dueDate: null,
    dueOverdue: false,
    startDate: null,
    version: 4,
    ...over,
  };
}

const ALPHA: RowOptions = {
  statuses: [A_TODO, A_DOING, A_DONE],
  // Open may only move to Building.
  allowedMoves: { "a-todo": ["a-doing"], "a-doing": ["a-done"], "a-done": [] },
  members: [
    { userId: "u-asha", name: "Asha Rao", avatarUrl: null },
    { userId: "u-ravi", name: "Ravi Menon", avatarUrl: null },
  ],
};

/** The workspace's wiring, cut down: rows in state, options per project, the shared write loop. */
function Harness({
  initial,
  options,
  prefetch = () => {},
}: {
  initial: CrossProjectIssueDto[];
  options: Record<string, RowOptions>;
  prefetch?: (item: IssueListItemDto) => void;
}) {
  const [rows, setRows] = useState(initial);
  const generation = useRef(0);
  const replaceItem = useCallback(
    (id: string, next: (item: IssueListItemDto) => IssueListItemDto) =>
      setRows((all) => all.map((r) => (r.id === id ? { ...r, ...next(r) } : r))),
    [],
  );
  const membersOf = useCallback((item: IssueListItemDto) => options[item.projectId]?.members ?? [], [options]);
  const edits = useRowEdits({ replaceItem, membersOf, generation });
  return (
    <RowEditingProvider
      value={{
        canEdit: (item) => !("readOnly" in item && item.readOnly === true),
        optionsFor: (item) => options[item.projectId] ?? null,
        prefetch,
        pending: edits.pending,
        onEdit: (item, edit) => void edits.onEdit(item, edit),
        showStart: false,
      }}
    >
      <IssueTable rows={rows} loading={false} selected={new Set()} onToggle={() => {}} onToggleAll={() => {}} empty={null} />
    </RowEditingProvider>
  );
}

const MEMBER_ROW = row({});
const VIEWER_ROW = row({
  id: "i2",
  projectId: "pb",
  projectKey: "BBB",
  projectName: "Beta",
  key: "BBB-7",
  title: "Beta task",
  readOnly: true,
});

describe("IssueTable inline edit — who may edit (FILT-15)", () => {
  it("draws controls on the member's row and values on the viewer's", () => {
    render(<Harness initial={[MEMBER_ROW, VIEWER_ROW]} options={{ pa: ALPHA }} />);
    expect(screen.getByRole("button", { name: "AAA-1 status: Open" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "AAA-1 priority: medium" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "AAA-1 assignee: unassigned" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "AAA-1 due date: none" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^BBB-7 / })).toBeNull();
    // The viewer's row still shows its values: its status pill is the second "Open".
    expect(screen.getAllByText("Open")).toHaveLength(2);
  });

  it("offers only the row's own workflow moves and its own project's members", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[MEMBER_ROW]} options={{ pa: ALPHA, pb: { ...ALPHA, members: [{ userId: "u-x", name: "Outsider", avatarUrl: null }] } }} />);

    await user.click(screen.getByRole("button", { name: "AAA-1 status: Open" }));
    const moves = screen.getAllByRole("menuitem").map((m) => m.textContent);
    expect(moves).toEqual([expect.stringContaining("Open"), expect.stringContaining("Building")]);
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "AAA-1 assignee: unassigned", hidden: true }));
    const people = screen.getAllByRole("menuitem").map((m) => m.textContent ?? "");
    expect(people.some((p) => p.includes("Asha Rao"))).toBe(true);
    expect(people.some((p) => p.includes("Ravi Menon"))).toBe(true);
    expect(people.some((p) => p.includes("Outsider"))).toBe(false);
  });

  it("reads a project's options when a cell is first used, and says Loading meanwhile", async () => {
    const user = userEvent.setup();
    const prefetch = vi.fn();
    render(<Harness initial={[MEMBER_ROW]} options={{}} prefetch={prefetch} />);
    await user.click(screen.getByRole("button", { name: "AAA-1 status: Open" }));
    expect(prefetch).toHaveBeenCalledWith(expect.objectContaining({ id: "i1", projectId: "pa" }));
    expect(screen.getByRole("menuitem", { name: "Loading…" }).getAttribute("aria-disabled")).toBe("true");
  });
});

describe("IssueTable inline edit — the write (FILT-15)", () => {
  it("shows the new priority at once and keeps the server's answer", async () => {
    const user = userEvent.setup();
    apiRequest.mockResolvedValue({ priority: "HIGH", version: 5 });
    render(<Harness initial={[MEMBER_ROW]} options={{ pa: ALPHA }} />);
    await user.click(screen.getByRole("button", { name: "AAA-1 priority: medium" }));
    await user.click(screen.getByRole("menuitem", { name: "High" }));
    expect(apiRequest).toHaveBeenCalledWith("/api/issues/i1", {
      method: "PATCH",
      body: { priority: "HIGH", expectedVersion: 4 },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "AAA-1 priority: high" })).toBeTruthy());
  });

  it("runs a status change through the workflow transition, and rolls back with a toast when refused", async () => {
    const user = userEvent.setup();
    let refuse: (e: Error) => void = () => {};
    apiRequest.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    render(<Harness initial={[MEMBER_ROW]} options={{ pa: ALPHA }} />);

    await user.click(screen.getByRole("button", { name: "AAA-1 status: Open" }));
    await user.click(screen.getByRole("menuitem", { name: /Building/ }));
    expect(apiRequest).toHaveBeenCalledWith("/api/issues/i1/transition", {
      method: "POST",
      body: { statusId: "a-doing", expectedVersion: 4 },
    });
    // Optimistic, and the row waits while its write is in flight.
    const pending = await screen.findByRole("button", { name: "AAA-1 status: Building" });
    expect((pending as HTMLButtonElement).disabled).toBe(true);

    refuse(new Error("That move isn't allowed by this project's workflow."));
    await waitFor(() => expect(screen.getByRole("button", { name: "AAA-1 status: Open" })).toBeTruthy());
    expect(toastError).toHaveBeenCalledWith("That move isn't allowed by this project's workflow.");
  });

  it("rolls an assignee back to nobody when the write is refused", async () => {
    const user = userEvent.setup();
    apiRequest.mockRejectedValue(new Error("This issue was changed by someone else."));
    render(<Harness initial={[MEMBER_ROW]} options={{ pa: ALPHA }} />);
    await user.click(screen.getByRole("button", { name: "AAA-1 assignee: unassigned" }));
    await user.click(screen.getByRole("menuitem", { name: /Ravi Menon/ }));
    expect(apiRequest).toHaveBeenCalledWith("/api/issues/i1", {
      method: "PATCH",
      body: { assigneeId: "u-ravi", expectedVersion: 4 },
    });
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("This issue was changed by someone else."));
    expect(screen.getByRole("button", { name: "AAA-1 assignee: unassigned" })).toBeTruthy();
  });

  it("never opens the row when a cell is used", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[MEMBER_ROW]} options={{ pa: ALPHA }} />);
    const before = window.location.href;
    await user.click(screen.getByRole("button", { name: "AAA-1 priority: medium" }));
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(window.location.href).toBe(before);
  });
});

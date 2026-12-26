import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

// No timesheet policy: the organization's clock is UTC (ADR-0095).
vi.mock("@/shared/lib/org-day.repository", () => ({
  OrgDayRepository: { policyZones: async () => [] },
}));
vi.mock("@/features/board/repositories/board.repository", () => ({
  BOARD_COLUMN_LIMIT: 100,
  BOARD_COLUMN_PAGE: 50,
  BOARD_LANE_PAGE: 20,
  BoardRepository: {
    columnItems: vi.fn(),
    countByCategory: vi.fn(),
    countByStatusId: vi.fn(),
    laneCounts: vi.fn(),
    people: vi.fn(),
    epics: vi.fn(),
  },
}));
vi.mock("@/features/workflow/repositories/workflow.repository", () => ({
  WorkflowRepository: { list: vi.fn(), listTransitions: vi.fn() },
}));

vi.mock("@/features/projects/services/project.service", () => ({
  ProjectService: {
    getContext: vi.fn(),
    getMemberRole: vi.fn(),
  },
}));

import { BoardRepository } from "@/features/board/repositories/board.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import { WorkflowRepository } from "@/features/workflow/repositories/workflow.repository";
import { BoardService } from "./board.service";
import { NotFoundError } from "@/shared/lib/errors";

// The service adds the organization's today to every filter it reads with (ADR-0095).
const TODAY = expect.any(String);
const ZONE = expect.any(String);

const repo = vi.mocked(BoardRepository);
const projects = vi.mocked(ProjectService);
const workflow = vi.mocked(WorkflowRepository);

// The seeded four (30_workflow BR-7) — what every project starts with, so these
// tests keep describing the board they described before statuses became data.
const STATUSES = [
  { id: "st-todo", name: "To Do", category: "TODO", color: "slate", position: 0, isDefault: true },
  { id: "st-ip", name: "In Progress", category: "IN_PROGRESS", color: "sky", position: 1, isDefault: false },
  { id: "st-review", name: "In Review", category: "IN_REVIEW", color: "amber", position: 2, isDefault: false },
  { id: "st-done", name: "Done", category: "DONE", color: "emerald", position: 3, isDefault: false },
] as const;

const actor: Actor = { userId: "user-1", orgRole: "MEMBER", organizationId: "org-1" };
const ctx = {
  id: "proj-1",
  organizationId: "org-1",
  key: "ENG",
  name: "Engineering",
  status: "ACTIVE" as const,
  enforceTransitions: false,
};

function card(id: string, statusId: string) {
  const status = STATUSES.find((s) => s.id === statusId)!;
  return {
    id,
    projectId: "proj-1",
    key: `ENG-${id}`,
    type: "TASK",
    title: id,
    status: status.category,
    workflowStatus: status,
    priority: "MEDIUM",
    storyPoints: null,
    dueDate: null,
    updatedAt: new Date("2026-07-14T00:00:00Z"),
    version: 0,
    assignee: null,
    labels: [],
    components: [],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  projects.getContext.mockResolvedValue(ctx);
  workflow.list.mockResolvedValue(STATUSES as never);
  // One card per column, keyed by status id, so we can assert column mapping.
  repo.columnItems.mockImplementation(
    ((_p: string, statusId: string) => Promise.resolve([card(statusId, statusId)])) as never,
  );
  repo.countByCategory.mockResolvedValue([
    { status: "TODO", _count: { _all: 3 } },
    { status: "DONE", _count: { _all: 1 } },
  ] as never);
  repo.countByStatusId.mockResolvedValue([
    { statusId: "st-todo", _count: { _all: 3 } },
    { statusId: "st-done", _count: { _all: 1 } },
  ] as never);
});

describe("getBoard", () => {
  it("returns a column per project status, in the team's order, each ordered by rank", async () => {
    projects.getMemberRole.mockResolvedValue("MEMBER");
    const board = await BoardService.getBoard(actor, "proj-1", {});
    expect(board.columns.map((c) => c.status.category)).toEqual([
      "TODO",
      "IN_PROGRESS",
      "IN_REVIEW",
      "DONE",
    ]);
    expect(board.columns[0]!.items).toHaveLength(1);
  });

  it("computes per-status counts with ALL as the sum", async () => {
    projects.getMemberRole.mockResolvedValue("MEMBER");
    const board = await BoardService.getBoard(actor, "proj-1", {});
    expect(board.counts).toMatchObject({
      ALL: 4,
      TODO: 3,
      IN_PROGRESS: 0,
      IN_REVIEW: 0,
      DONE: 1,
    });
  });

  it("grants canWrite to MEMBER/LEAD", async () => {
    projects.getMemberRole.mockResolvedValue("LEAD");
    const board = await BoardService.getBoard(actor, "proj-1", {});
    expect(board.canWrite).toBe(true);
  });

  it("makes the board read-only (canWrite=false) for a VIEWER (BR-5)", async () => {
    projects.getMemberRole.mockResolvedValue("VIEWER");
    const board = await BoardService.getBoard(actor, "proj-1", {});
    expect(board.canWrite).toBe(false);
  });

  it("still shows the board to a non-member of the project (org-visible, BR-1)", async () => {
    projects.getMemberRole.mockResolvedValue(null);
    const board = await BoardService.getBoard(actor, "proj-1", {});
    expect(board.canWrite).toBe(false);
    expect(board.columns).toHaveLength(4);
  });

  it("echoes the applied filter and passes it to the repository", async () => {
    projects.getMemberRole.mockResolvedValue("MEMBER");
    const filter = { assigneeId: "u-9", type: "BUG" as const };
    const board = await BoardService.getBoard(actor, "proj-1", filter);
    expect(board.appliedFilter).toEqual(filter);
    expect(repo.columnItems).toHaveBeenCalledWith(
      "proj-1",
      "st-todo",
      { ...filter, today: TODAY, timeZone: ZONE },
      { take: 50 },
      { sort: "RANK", lane: undefined },
    );
  });

  // UX-5 — a column used to stop at 100 cards with no way to reach card 101,
  // while its header cheerfully counted 137.
  it("trims the take+1 probe row and reports a cursor when a column has more", async () => {
    projects.getMemberRole.mockResolvedValue("MEMBER");
    // 51 rows back for a page of 50 — the 51st exists only to answer "is there
    // more" and must never reach the client.
    repo.columnItems.mockResolvedValue(
      Array.from({ length: 51 }, (_, i) => card(`c${i}`, "st-todo")) as never,
    );
    const board = await BoardService.getBoard(actor, "proj-1", {});
    const column = board.columns[0]!;
    expect(column.items).toHaveLength(50);
    expect(column.nextCursor).toBe("c49");
  });

  it("reports no cursor when the column fits on one page", async () => {
    projects.getMemberRole.mockResolvedValue("MEMBER");
    repo.columnItems.mockResolvedValue([card("only", "st-todo")] as never);
    const board = await BoardService.getBoard(actor, "proj-1", {});
    expect(board.columns[0]!.items).toHaveLength(1);
    expect(board.columns[0]!.nextCursor).toBeNull();
  });

  it("treats a project in another org as absent (F-1 tenant scope)", async () => {
    projects.getContext.mockResolvedValue({ ...ctx, organizationId: "org-2" });
    await expect(BoardService.getBoard(actor, "proj-1", {})).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("throws NotFound when the project does not exist", async () => {
    projects.getContext.mockResolvedValue(null);
    await expect(BoardService.getBoard(actor, "proj-1", {})).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

// ---- ADR-0064: sort, swimlanes, drop hints (05_board BR-10 to BR-12) ----

describe("sort", () => {
  it("reads every column in the chosen order", async () => {
    projects.getMemberRole.mockResolvedValue("MEMBER");
    const board = await BoardService.getBoard(actor, "proj-1", {}, { sort: "DUE_DATE_ASC", group: "NONE" });
    expect(board.sort).toBe("DUE_DATE_ASC");
    for (const status of STATUSES) {
      expect(repo.columnItems).toHaveBeenCalledWith(
        "proj-1",
        status.id,
        { today: TODAY, timeZone: ZONE },
        { take: 50 },
        { sort: "DUE_DATE_ASC", lane: undefined },
      );
    }
  });
});

describe("allowed moves (BR-12)", () => {
  it("is null when the project does not enforce its transitions", async () => {
    const board = await BoardService.getBoard(actor, "proj-1", {});
    expect(board.allowedMoves).toBeNull();
    expect(workflow.listTransitions).not.toHaveBeenCalled();
  });

  it("maps every status to where it may go when the project enforces them", async () => {
    projects.getContext.mockResolvedValue({ ...ctx, enforceTransitions: true });
    workflow.listTransitions.mockResolvedValue([
      { id: "t1", fromStatusId: "st-todo", toStatusId: "st-ip" },
      { id: "t2", fromStatusId: "st-ip", toStatusId: "st-review" },
    ] as never);
    const board = await BoardService.getBoard(actor, "proj-1", {});
    expect(board.allowedMoves).toEqual({
      "st-todo": ["st-ip"],
      "st-ip": ["st-review"],
      "st-review": [],
      "st-done": [],
    });
  });
});

describe("swimlanes (BR-11)", () => {
  it("draws one lane per assignee by name, Unassigned last, with counts per status", async () => {
    repo.laneCounts.mockResolvedValue([
      { key: "u-zed", statusId: "st-todo", count: 2 },
      { key: "none", statusId: "st-ip", count: 1 },
      { key: "u-amy", statusId: "st-todo", count: 1 },
      { key: "u-amy", statusId: "st-done", count: 4 },
    ]);
    repo.people.mockResolvedValue([
      { id: "u-zed", name: "Zed", avatarUrl: null },
      { id: "u-amy", name: "Amy", avatarUrl: "a.png" },
    ] as never);
    const board = await BoardService.getBoard(actor, "proj-1", {}, { sort: "RANK", group: "ASSIGNEE" });

    expect(board.lanes!.map((l) => l.label)).toEqual(["Amy", "Zed", "Unassigned"]);
    expect(board.lanes![0]).toMatchObject({
      key: "u-amy",
      avatarUrl: "a.png",
      count: 5,
      counts: { "st-todo": 1, "st-done": 4 },
    });
    expect(board.lanesTotal).toBe(3);
    // Grouped, the cards live in the lanes; the columns only head them.
    expect(board.columns.every((c) => c.items.length === 0)).toBe(true);
    // Each lane's column reads narrow to that lane, 20 at a time.
    expect(repo.columnItems).toHaveBeenCalledWith(
      "proj-1",
      "st-todo",
      { today: TODAY, timeZone: ZONE },
      { take: 20 },
      { sort: "RANK", lane: { group: "ASSIGNEE", key: "none" } },
    );
  });

  it("loads cards for the first 3 lanes only, and caps the lanes at 50", async () => {
    const people = Array.from({ length: 60 }, (_, i) => ({
      id: `u-${String(i).padStart(2, "0")}`,
      name: `P${String(i).padStart(2, "0")}`,
      avatarUrl: null,
    }));
    repo.laneCounts.mockResolvedValue(people.map((p) => ({ key: p.id, statusId: "st-todo", count: 1 })));
    repo.people.mockResolvedValue(people as never);
    const board = await BoardService.getBoard(actor, "proj-1", {}, { sort: "RANK", group: "ASSIGNEE" });

    expect(board.lanes).toHaveLength(50);
    expect(board.lanesTotal).toBe(60);
    expect(board.lanes!.filter((l) => l.columns !== null)).toHaveLength(3);
    expect(board.lanes!.slice(0, 3).every((l) => l.columns !== null)).toBe(true);
  });

  it("orders priority lanes Highest to Lowest and never adds an empty lane", async () => {
    repo.laneCounts.mockResolvedValue([
      { key: "LOW", statusId: "st-todo", count: 1 },
      { key: "HIGHEST", statusId: "st-todo", count: 1 },
    ]);
    const board = await BoardService.getBoard(actor, "proj-1", {}, { sort: "RANK", group: "PRIORITY" });
    expect(board.lanes!.map((l) => l.label)).toEqual(["Highest", "Low"]);
  });

  it("names epic lanes by title with the key, No epic last", async () => {
    repo.laneCounts.mockResolvedValue([
      { key: "none", statusId: "st-todo", count: 1 },
      { key: "ep-1", statusId: "st-todo", count: 2 },
    ]);
    repo.epics.mockResolvedValue([{ id: "ep-1", key: "ENG-1", title: "Billing" }] as never);
    const board = await BoardService.getBoard(actor, "proj-1", {}, { sort: "RANK", group: "EPIC" });
    expect(board.lanes!.map((l) => [l.label, l.issueKey])).toEqual([
      ["Billing", "ENG-1"],
      ["No epic", null],
    ]);
  });

  it("reads one lane's columns with that lane's counts", async () => {
    repo.laneCounts.mockResolvedValue([
      { key: "u-amy", statusId: "st-todo", count: 7 },
      { key: "u-zed", statusId: "st-todo", count: 2 },
    ]);
    const lane = { group: "ASSIGNEE" as const, key: "u-amy" };
    const { columns } = await BoardService.getLane(actor, "proj-1", lane, {}, "RANK");
    expect(columns.find((c) => c.status.id === "st-todo")!.count).toBe(7);
    expect(repo.columnItems).toHaveBeenCalledWith("proj-1", "st-todo", { today: TODAY, timeZone: ZONE }, { take: 20 }, { sort: "RANK", lane });
  });

  it("treats a project in another org as absent for a lane read too", async () => {
    projects.getContext.mockResolvedValue({ ...ctx, organizationId: "org-2" });
    await expect(
      BoardService.getLane(actor, "proj-1", { group: "ASSIGNEE", key: "none" }, {}, "RANK"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

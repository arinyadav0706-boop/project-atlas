import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

// No timesheet policy: the organization's clock is UTC (ADR-0095).
vi.mock("@/shared/lib/org-day.repository", () => ({
  OrgDayRepository: { policyZones: async () => [] },
}));
vi.mock("@/features/backlog/repositories/backlog.repository", () => ({
  DEFAULT_BACKLOG_PAGE_SIZE: 50,
  MAX_BACKLOG_PAGE_SIZE: 100,
  BacklogRepository: {
    listUnscheduled: vi.fn(),
    countUnscheduled: vi.fn(),
    epicCounts: vi.fn(),
    epicGroupPage: vi.fn(),
    countEpicGroups: vi.fn(),
    deletedEpicIds: vi.fn(),
  },
}));
vi.mock("@/features/projects/services/project.service", () => ({
  ProjectService: {
    getContext: vi.fn(),
    getMemberRole: vi.fn(),
  },
}));

import { BacklogRepository } from "@/features/backlog/repositories/backlog.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import { BacklogService } from "./backlog.service";
import { NotFoundError } from "@/shared/lib/errors";

// The service adds the organization's today to every filter it reads with (ADR-0095).
const TODAY = expect.any(String);
const ZONE = expect.any(String);

const repo = vi.mocked(BacklogRepository);
const projects = vi.mocked(ProjectService);

const actor: Actor = { userId: "user-1", orgRole: "MEMBER", organizationId: "org-1" };
const ctx = {
  id: "proj-1",
  organizationId: "org-1",
  key: "ENG",
  name: "Engineering",
  status: "ACTIVE" as const,
  enforceTransitions: false,
};

function card(id: string) {
  return {
    id,
    projectId: "proj-1",
    key: `ENG-${id}`,
    type: "TASK",
    title: id,
    status: "TODO",
    priority: "MEDIUM",
    storyPoints: null,
    dueDate: null,
    updatedAt: new Date("2026-07-14T00:00:00Z"),
    version: 0,
    assignee: null,
    epicId: null,
    epic: null,
    // The repository always selects these two joins, so the fixture must carry
    // them — a card without them is a shape the service never actually sees.
    labels: [],
    components: [],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  projects.getContext.mockResolvedValue(ctx);
  repo.listUnscheduled.mockResolvedValue([card("a"), card("b")] as never);
  repo.countUnscheduled.mockResolvedValue(2 as never);
});

describe("getBacklog", () => {
  it("returns unscheduled items ordered by the repository, with no more page", async () => {
    projects.getMemberRole.mockResolvedValue("MEMBER");
    const backlog = await BacklogService.getBacklog(actor, "proj-1", {});
    expect(backlog.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(backlog.nextCursor).toBeNull();
  });

  it("detects a further page and returns the last visible id as the cursor", async () => {
    projects.getMemberRole.mockResolvedValue("MEMBER");
    // pageSize + 1 rows signals another page; the extra row is trimmed.
    const rows = Array.from({ length: 51 }, (_, n) => card(`i${n}`));
    repo.listUnscheduled.mockResolvedValue(rows as never);
    const backlog = await BacklogService.getBacklog(actor, "proj-1", {});
    expect(backlog.items).toHaveLength(50);
    expect(backlog.nextCursor).toBe("i49");
  });

  it("grants canWrite to MEMBER/LEAD", async () => {
    projects.getMemberRole.mockResolvedValue("LEAD");
    const backlog = await BacklogService.getBacklog(actor, "proj-1", {});
    expect(backlog.canWrite).toBe(true);
  });

  it("makes the backlog read-only (canWrite=false) for a VIEWER (BR-3)", async () => {
    projects.getMemberRole.mockResolvedValue("VIEWER");
    const backlog = await BacklogService.getBacklog(actor, "proj-1", {});
    expect(backlog.canWrite).toBe(false);
  });

  it("still shows the backlog to a non-member (org-visible)", async () => {
    projects.getMemberRole.mockResolvedValue(null);
    const backlog = await BacklogService.getBacklog(actor, "proj-1", {});
    expect(backlog.canWrite).toBe(false);
    expect(backlog.items).toHaveLength(2);
  });

  it("caps an over-large take at MAX_BACKLOG_PAGE_SIZE", async () => {
    projects.getMemberRole.mockResolvedValue("MEMBER");
    await BacklogService.getBacklog(actor, "proj-1", {}, { take: 5000 });
    expect(repo.listUnscheduled).toHaveBeenCalledWith(
      "proj-1",
      { today: TODAY, timeZone: ZONE },
      { cursor: undefined, take: 100 },
    );
  });

  it("treats a project in another org as absent (F-1 tenant scope)", async () => {
    projects.getContext.mockResolvedValue({ ...ctx, organizationId: "org-2" });
    await expect(BacklogService.getBacklog(actor, "proj-1", {})).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("throws NotFound when the project does not exist", async () => {
    projects.getContext.mockResolvedValue(null);
    await expect(BacklogService.getBacklog(actor, "proj-1", {})).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe("group by epic (BR-11, ADR-0065)", () => {
  const epic = (id: string, status = "TODO") => ({ id, key: `ENG-${id}`, title: `Epic ${id}`, status });

  // The project's live epics, oldest first, and the backlog's per-epic
  // counts; the mocks answer as the repository's where clauses and keyset
  // would.
  function projectEpics(all: ReturnType<typeof epic>[], counts: Map<string | null, number>) {
    repo.epicCounts.mockResolvedValue(counts);
    const heads = (openEmpty: boolean) =>
      all.filter((e) => (counts.get(e.id) ?? 0) > 0 || (openEmpty && e.status !== "DONE"));
    repo.epicGroupPage.mockImplementation((async (
      _p: string,
      _f: unknown,
      openEmpty: boolean,
      page: { after?: string; take: number },
    ) => {
      const list = heads(openEmpty);
      const start = page.after ? list.findIndex((e) => e.id === page.after) + 1 : 0;
      return list.slice(start, start + page.take + 1);
    }) as never);
    repo.countEpicGroups.mockImplementation((async (
      _p: string,
      _f: unknown,
      openEmpty: boolean,
      after?: string,
    ) => {
      const list = heads(openEmpty);
      return after ? list.length - (list.findIndex((e) => e.id === after) + 1) : list.length;
    }) as never);
    repo.deletedEpicIds.mockResolvedValue(
      [...counts.keys()].filter((id): id is string => id !== null && !all.some((e) => e.id === id)),
    );
  }

  beforeEach(() => {
    projects.getContext.mockResolvedValue(ctx);
    projects.getMemberRole.mockResolvedValue("MEMBER");
    repo.listUnscheduled.mockResolvedValue([card("a")] as never);
  });

  it("counts every group on the server and opens the first 3 with issues", async () => {
    projectEpics(
      [epic("e1"), epic("e2"), epic("e3"), epic("e4"), epic("e5")],
      new Map<string | null, number>([["e1", 412], ["e3", 268], ["e4", 97], ["e5", 3], [null, 1363]]),
    );
    const dto = await BacklogService.getBacklog(actor, "proj-1", {}, { take: 25 }, { group: "EPIC" });
    const groups = dto.groups!;
    expect(groups.map((g) => [g.title, g.count])).toEqual([
      ["Epic e1", 412],
      // An open epic with nothing in the backlog is still a drop target.
      ["Epic e2", 0],
      ["Epic e3", 268],
      ["Epic e4", 97],
      ["Epic e5", 3],
      ["No epic", 1363],
    ]);
    expect(groups.map((g) => g.items !== null)).toEqual([true, false, true, true, false, false]);
    expect(dto.total).toBe(412 + 268 + 97 + 3 + 1363);
    expect(dto.items).toEqual([]);
    expect(repo.listUnscheduled).toHaveBeenCalledWith("proj-1", { epicId: "e1", today: TODAY, timeZone: ZONE }, { take: 25 });
    // Fewer epics than a page: every group at once, nothing more to show.
    expect(dto.epicCursor).toBeNull();
    expect(dto.moreEpics).toBe(0);
  });

  it("pages the epic groups 50 at a time, Deleted epic and No epic with the first (PERF-31)", async () => {
    const all = Array.from({ length: 120 }, (_, i) => epic(`e${i + 1}`, i % 10 === 9 ? "DONE" : "TODO"));
    // e120 is done but has issues, so it still heads a group; e10, e20… don't.
    projectEpics(all, new Map<string | null, number>([["e1", 5], ["e120", 2], ["gone", 4], [null, 7]]));
    const first = await BacklogService.getBacklog(actor, "proj-1", {}, {}, { group: "EPIC" });
    const heads = all.filter((e) => e.status !== "DONE" || e.id === "e120");
    expect(first.groups!.map((g) => g.title)).toEqual([
      ...heads.slice(0, 50).map((e) => e.title),
      "Deleted epic",
      "No epic",
    ]);
    expect(first.epicCursor).toBe(heads[49]!.id);
    expect(first.moreEpics).toBe(heads.length - 50);
    expect(first.total).toBe(5 + 2 + 4 + 7);

    const second = await BacklogService.getBacklog(
      actor, "proj-1", {}, {}, { group: "EPIC", epicCursor: first.epicCursor! },
    );
    // Only epic groups, all closed until opened.
    expect(second.groups!.map((g) => g.title)).toEqual(heads.slice(50, 100).map((e) => e.title));
    expect(second.groups!.every((g) => g.items === null)).toBe(true);
    expect(second.moreEpics).toBe(heads.length - 100);
    expect(second.total).toBe(first.total);

    const last = await BacklogService.getBacklog(
      actor, "proj-1", {}, {}, { group: "EPIC", epicCursor: second.epicCursor! },
    );
    expect(last.groups!.map((g) => [g.title, g.count])).toEqual(
      heads.slice(100).map((e) => [e.title, e.id === "e120" ? 2 : 0]),
    );
    expect(last.epicCursor).toBeNull();
    expect(last.moreEpics).toBe(0);
    expect(repo.deletedEpicIds).toHaveBeenCalledTimes(1);
  });

  it("hides a done epic with no backlog issues, and empty groups under a filter", async () => {
    projectEpics([epic("done", "DONE"), epic("open")], new Map<string | null, number>([[null, 2]]));
    const plain = await BacklogService.getBacklog(actor, "proj-1", {}, {}, { group: "EPIC" });
    expect(plain.groups!.map((g) => g.title)).toEqual(["Epic open", "No epic"]);

    const filtered = await BacklogService.getBacklog(actor, "proj-1", { priority: "HIGH" }, {}, { group: "EPIC" });
    expect(filtered.groups!.map((g) => g.title)).toEqual(["No epic"]);
    expect(repo.listUnscheduled).toHaveBeenLastCalledWith(
      "proj-1",
      { priority: "HIGH", epicId: undefined, noEpic: true, today: TODAY, timeZone: ZONE },
      { take: 50 },
    );
  });

  it("counts issues whose epic no longer exists as a Deleted epic group", async () => {
    projectEpics([], new Map<string | null, number>([["gone", 4]]));
    const dto = await BacklogService.getBacklog(actor, "proj-1", {}, {}, { group: "EPIC" });
    expect(dto.groups!.map((g) => [g.title, g.count])).toEqual([
      ["Deleted epic", 4],
      ["No epic", 0],
    ]);
  });

  it("returns a flat page, with no groups, when not grouped", async () => {
    repo.countUnscheduled.mockResolvedValue(1);
    const dto = await BacklogService.getBacklog(actor, "proj-1");
    expect(dto.groups).toBeNull();
    expect(repo.epicCounts).not.toHaveBeenCalled();
  });
});

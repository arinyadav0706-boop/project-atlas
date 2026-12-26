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
    epics: vi.fn(),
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

  beforeEach(() => {
    projects.getContext.mockResolvedValue(ctx);
    projects.getMemberRole.mockResolvedValue("MEMBER");
    repo.listUnscheduled.mockResolvedValue([card("a")] as never);
  });

  it("counts every group on the server and opens the first 3 with issues", async () => {
    repo.epics.mockResolvedValue([epic("e1"), epic("e2"), epic("e3"), epic("e4"), epic("e5")] as never);
    repo.epicCounts.mockResolvedValue(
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
  });

  it("hides a done epic with no backlog issues, and empty groups under a filter", async () => {
    repo.epics.mockResolvedValue([epic("done", "DONE"), epic("open")] as never);
    repo.epicCounts.mockResolvedValue(new Map<string | null, number>([[null, 2]]));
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
    repo.epics.mockResolvedValue([] as never);
    repo.epicCounts.mockResolvedValue(new Map<string | null, number>([["gone", 4]]));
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

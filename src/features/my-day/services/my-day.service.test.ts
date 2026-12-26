import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/my-day/repositories/day-plan.repository", () => ({
  DayPlanRepository: {
    items: vi.fn(),
    liveIds: vi.fn(),
    findItem: vi.fn(),
    findByIssue: vi.fn(),
    nextPosition: vi.fn(),
    countLive: vi.fn(),
    add: vi.fn(),
    addMany: vi.fn(),
    setDone: vi.fn(),
    remove: vi.fn(),
    reorder: vi.fn(),
    visibleIssue: vi.fn(),
    dueOrOverdue: vi.fn(),
    startedBetween: vi.fn(),
    openVisibleIssues: vi.fn(),
    latestPlanDay: vi.fn(),
  },
}));
// The organization's zone comes from the shared helper (ADR-0095, HOME-23).
vi.mock("@/shared/lib/org-day.repository", () => ({
  OrgDayRepository: { policyZones: vi.fn() },
}));
vi.mock("@/features/home/services/home.service", () => ({
  HomeService: { memberProjectIds: vi.fn() },
}));
vi.mock("@/features/projects/services/project.service", () => ({
  ProjectService: { getMemberRole: vi.fn() },
}));
vi.mock("@/features/workflow/services/workflow.service", () => ({
  WorkflowService: { reachableStatuses: vi.fn() },
}));

import { DayPlanRepository } from "@/features/my-day/repositories/day-plan.repository";
import { OrgDayRepository } from "@/shared/lib/org-day.repository";
import type { PlanIssueRow, PlanItemRow } from "@/features/my-day/repositories/day-plan.repository";
import { HomeService } from "@/features/home/services/home.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { WorkflowService } from "@/features/workflow/services/workflow.service";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { ConflictError, NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";

const repo = vi.mocked(DayPlanRepository);
const zones = vi.mocked(OrgDayRepository);
const policy = (timezone: string) => [{ effectiveFrom: new Date("2000-01-03T00:00:00Z"), timezone }];
const member: Actor = { userId: "u1", orgRole: "MEMBER", organizationId: "org-1" };

function issue(id: string, over: Partial<PlanIssueRow> = {}): PlanIssueRow {
  return {
    id,
    key: `EAG-${id}`,
    title: `Issue ${id}`,
    projectId: "p1",
    type: "TASK",
    priority: "MEDIUM",
    status: "TODO",
    dueDate: null,
    workflowStatus: { name: "To do" },
    project: { name: "Project" },
    ...over,
  };
}

function item(id: string, issueRow: PlanIssueRow, doneAt: Date | null = null, position = 0): PlanItemRow {
  return { id, position, doneAt, issueId: issueRow.id, issue: issueRow };
}

beforeEach(() => {
  vi.resetAllMocks();
  // 10:00 UTC on Sunday 27 Dec 2026; UTC organization unless a test says otherwise.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-27T10:00:00Z"));
  zones.policyZones.mockResolvedValue([]);
  repo.items.mockResolvedValue([]);
  repo.dueOrOverdue.mockResolvedValue([]);
  repo.startedBetween.mockResolvedValue([]);
  repo.openVisibleIssues.mockResolvedValue([]);
  repo.latestPlanDay.mockResolvedValue(null);
  vi.mocked(HomeService.memberProjectIds).mockResolvedValue(["p1"]);
});
afterEach(() => vi.useRealTimers());

describe("the day (BR-2, BR-3)", () => {
  it("is the organization's day, from the policy's zone", async () => {
    vi.setSystemTime(new Date("2026-12-27T19:30:00Z"));
    zones.policyZones.mockResolvedValue(policy("Asia/Kolkata"));
    const day = await MyDayService.day({ ...member, organizationId: "org-in" }, "today");
    expect(day).toMatchObject({ date: "2026-12-28", today: "2026-12-28", timeZone: "Asia/Kolkata", editable: true });
  });

  it("refuses a write for any day but today", async () => {
    await expect(MyDayService.add(member, "2026-12-26", "i1")).rejects.toBeInstanceOf(ConflictError);
    expect(repo.add).not.toHaveBeenCalled();
  });

  it("reads a past day without suggestions", async () => {
    const day = await MyDayService.day(member, "2026-12-20");
    expect(day.editable).toBe(false);
    expect(day.suggestions).toBeNull();
  });
});

describe("adding (BR-4)", () => {
  it("is a 404 for an issue I cannot open", async () => {
    repo.visibleIssue.mockResolvedValue(null);
    await expect(MyDayService.add(member, "today", "hidden")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("changes nothing for an issue already planned", async () => {
    repo.visibleIssue.mockResolvedValue({ id: "i1" } as never);
    repo.findByIssue.mockResolvedValue({ id: "d1", deletedAt: null });
    const result = await MyDayService.add(member, "today", "i1");
    expect(result.created).toBe(false);
    expect(repo.add).not.toHaveBeenCalled();
  });

  it("appends a new issue, or revives a removed one", async () => {
    repo.visibleIssue.mockResolvedValue({ id: "i1" } as never);
    repo.findByIssue.mockResolvedValue({ id: "d1", deletedAt: new Date() });
    repo.countLive.mockResolvedValue(2);
    repo.nextPosition.mockResolvedValue(2);
    const result = await MyDayService.add(member, "today", "i1");
    expect(result.created).toBe(true);
    expect(repo.add).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", organizationId: "org-1", issueId: "i1", position: 2 }),
    );
  });

  it("refuses a 51st item", async () => {
    repo.visibleIssue.mockResolvedValue({ id: "i1" } as never);
    repo.findByIssue.mockResolvedValue(null);
    repo.countLive.mockResolvedValue(50);
    await expect(MyDayService.add(member, "today", "i1")).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("reorder (BR-5)", () => {
  it("refuses a list that is not today's visible items", async () => {
    repo.items.mockResolvedValue([item("a", issue("1")), item("b", issue("2"))]);
    await expect(MyDayService.reorder(member, "today", ["a"])).rejects.toBeInstanceOf(ConflictError);
    await expect(MyDayService.reorder(member, "today", ["a", "x"])).rejects.toBeInstanceOf(ConflictError);
  });

  it("puts hidden items after the visible ones", async () => {
    repo.items.mockResolvedValue([item("a", issue("1")), item("b", issue("2"))]);
    repo.liveIds.mockResolvedValue([{ id: "a" }, { id: "gone" }, { id: "b" }]);
    await MyDayService.reorder(member, "today", ["b", "a"]);
    expect(repo.reorder).toHaveBeenCalledWith("u1", ["b", "a", "gone"]);
  });
});

describe("ticking (BR-6, BR-7)", () => {
  it("cannot untick an issue done in its project", async () => {
    repo.findItem.mockResolvedValue(item("a", issue("1", { status: "DONE" })));
    await expect(MyDayService.tick(member, "today", "a", false)).rejects.toBeInstanceOf(ConflictError);
  });

  it("is a 404 for an item that is not mine", async () => {
    repo.findItem.mockResolvedValue(null);
    await expect(MyDayService.tick(member, "today", "someone-elses", true)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("offers the first reachable Done status to someone who can edit", async () => {
    repo.findItem.mockResolvedValue(item("a", issue("1")));
    repo.visibleIssue.mockResolvedValue({
      id: "1",
      key: "EAG-1",
      projectId: "p1",
      status: "IN_PROGRESS",
      statusId: "s-prog",
      version: 4,
      project: { status: "ACTIVE" },
    });
    vi.mocked(ProjectService.getMemberRole).mockResolvedValue("MEMBER");
    vi.mocked(WorkflowService.reachableStatuses).mockResolvedValue([
      { id: "s-prog", name: "In progress", category: "IN_PROGRESS", color: "", position: 1, isDefault: false },
      { id: "s-shipped", name: "Shipped", category: "DONE", color: "", position: 4, isDefault: false },
      { id: "s-done", name: "Done", category: "DONE", color: "", position: 3, isDefault: false },
    ]);
    const { offer } = await MyDayService.tick(member, "today", "a", true);
    expect(offer).toEqual({ issueId: "1", issueKey: "EAG-1", statusId: "s-done", statusName: "Done", version: 4 });
    expect(repo.setDone).toHaveBeenCalledWith("u1", "a", expect.any(Date));
  });

  it("offers nothing to a viewer, on an archived project, or with no reachable Done", async () => {
    repo.findItem.mockResolvedValue(item("a", issue("1")));
    const base = { id: "1", key: "EAG-1", projectId: "p1", status: "TODO" as const, statusId: "s", version: 1 };
    repo.visibleIssue.mockResolvedValue({ ...base, project: { status: "ACTIVE" } });
    vi.mocked(ProjectService.getMemberRole).mockResolvedValue("VIEWER");
    expect((await MyDayService.tick(member, "today", "a", true)).offer).toBeNull();

    repo.visibleIssue.mockResolvedValue({ ...base, project: { status: "ARCHIVED" } });
    vi.mocked(ProjectService.getMemberRole).mockResolvedValue("LEAD");
    expect((await MyDayService.tick(member, "today", "a", true)).offer).toBeNull();

    repo.visibleIssue.mockResolvedValue({ ...base, project: { status: "ACTIVE" } });
    vi.mocked(WorkflowService.reachableStatuses).mockResolvedValue([
      { id: "s", name: "To do", category: "TODO", color: "", position: 0, isDefault: true },
    ]);
    expect((await MyDayService.tick(member, "today", "a", true)).offer).toBeNull();
  });

  it("counts an issue done elsewhere as done", async () => {
    repo.items.mockResolvedValue([
      item("a", issue("1", { status: "DONE" })),
      item("b", issue("2"), new Date()),
      item("c", issue("3")),
    ]);
    const day = await MyDayService.day(member, "today");
    expect(day).toMatchObject({ done: 2, total: 3 });
    expect(day.items[0]).toMatchObject({ done: true, doneElsewhere: true });
    expect(day.items[1]).toMatchObject({ done: true, doneElsewhere: false });
  });
});

describe("suggestions (BR-11)", () => {
  it("leaves out planned issues and lists started ones not already due", async () => {
    repo.items.mockResolvedValue([item("a", issue("1"))]);
    repo.dueOrOverdue.mockResolvedValue([issue("2", { dueDate: new Date("2026-12-20T00:00:00Z") })]);
    repo.startedBetween.mockResolvedValue(["1", "2", "3"]);
    repo.openVisibleIssues.mockResolvedValue([issue("3")]);
    const day = await MyDayService.day(member, "today");
    expect(repo.dueOrOverdue).toHaveBeenCalledWith(["p1"], "u1", new Date("2026-12-27T00:00:00Z"), ["1"], 8);
    expect(repo.openVisibleIssues).toHaveBeenCalledWith("org-1", ["3"]);
    expect(day.suggestions?.due.map((i) => i.id)).toEqual(["2"]);
    expect(day.suggestions?.due[0]?.overdue).toBe(true);
    expect(day.suggestions?.started.map((i) => i.id)).toEqual(["3"]);
  });

  it("asks for yesterday in the organization's zone", async () => {
    vi.setSystemTime(new Date("2026-12-27T19:30:00Z"));
    zones.policyZones.mockResolvedValue(policy("Asia/Kolkata"));
    await MyDayService.day({ ...member, organizationId: "org-in-2" }, "today");
    // Yesterday is the 27th there: 26th 18:30Z to 27th 18:30Z.
    expect(repo.startedBetween).toHaveBeenCalledWith(
      "org-in-2",
      "u1",
      new Date("2026-12-26T18:30:00Z"),
      new Date("2026-12-27T18:30:00Z"),
    );
  });

  it("carries over only unfinished items of the last plan", async () => {
    const yesterday = new Date("2026-12-26T00:00:00Z");
    repo.latestPlanDay.mockResolvedValue(yesterday);
    repo.items.mockImplementation(async (_u, _o, date) =>
      date.getTime() === yesterday.getTime()
        ? [
            item("y1", issue("1")),
            item("y2", issue("2"), new Date()),
            item("y3", issue("3", { status: "DONE" })),
            item("y4", issue("4")),
          ]
        : [item("t1", issue("4"))],
    );
    const day = await MyDayService.day(member, "today");
    expect(day.suggestions?.carryOver).toMatchObject({ fromDate: "2026-12-26" });
    expect(day.suggestions?.carryOver?.issues.map((i) => i.id)).toEqual(["1"]);
  });
});

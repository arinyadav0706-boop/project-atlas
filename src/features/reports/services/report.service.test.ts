import { beforeEach, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";
import type {
  BurndownData,
  CycleTimeData,
  StatusBreakdownData,
  VelocityData,
  WorkFlowData,
} from "@/features/reports/types/report.types";

// No timesheet policy: the organization's clock is UTC (ADR-0095).
vi.mock("@/shared/lib/org-day.repository", () => ({
  OrgDayRepository: { policyZones: async () => [] },
}));
vi.mock("@/features/projects/services/project.service", () => ({
  ProjectService: { getContext: vi.fn() },
}));
vi.mock("@/features/reports/repositories/report.repository", () => ({
  ReportRepository: {
    completedSprintVelocity: vi.fn(),
    statusBreakdown: vi.fn(),
    burndownSprints: vi.fn(),
    sprintCohort: vi.fn(),
    statusHistory: vi.fn(),
    nextPlannedSprint: vi.fn(),
    sprintIssueCount: vi.fn(),
    activeSprint: vi.fn(),
    sprintInProject: vi.fn(),
    workFlowRows: vi.fn(),
  },
}));

vi.mock("@/features/reports/repositories/delivery.repository", () => ({
  DeliveryRepository: { finishedIssues: vi.fn() },
}));

vi.mock("@/features/reports/repositories/sprint-scope.repository", () => ({
  SprintScopeRepository: {
    scopeRecord: vi.fn(),
    membershipChanges: vi.fn(),
    currentMemberIds: vi.fn(),
    scopeIssues: vi.fn(),
    outcomesBySprint: vi.fn(),
  },
}));

import { ProjectService } from "@/features/projects/services/project.service";
import { ReportRepository } from "@/features/reports/repositories/report.repository";
import { DeliveryRepository } from "@/features/reports/repositories/delivery.repository";
import { SprintScopeRepository } from "@/features/reports/repositories/sprint-scope.repository";
import { ReportService } from "./report.service";
import { NotFoundError } from "@/shared/lib/errors";

const projects = vi.mocked(ProjectService);
const repo = vi.mocked(ReportRepository);
const delivery = vi.mocked(DeliveryRepository);
const scopeRepo = vi.mocked(SprintScopeRepository);
const actor: Actor = { userId: "u-1", orgRole: "MEMBER", organizationId: "org-1" };

beforeEach(() => {
  vi.resetAllMocks();
  projects.getContext.mockResolvedValue({
    id: "p-1",
    organizationId: "org-1",
    key: "P",
    name: "P",
    status: "ACTIVE",
  } as never);
  // Sprints that started before scope tracking unless a test says otherwise.
  scopeRepo.scopeRecord.mockResolvedValue(null);
  scopeRepo.outcomesBySprint.mockResolvedValue([] as never);
});

it("lists the registered reports", async () => {
  const metas = await ReportService.listReports(actor, "p-1");
  // Order here is the display order on the Reports tab; burndown sits beside
  // velocity because both answer "how much did we deliver".
  expect(metas.map((m) => m.id)).toEqual([
    "velocity",
    "burndown",
    "status-breakdown",
    "cycle-time",
    "work-flow",
  ]);
});

it("velocity returns the sprint series in a typed envelope", async () => {
  repo.completedSprintVelocity.mockResolvedValue([{ name: "S1", points: 8, issues: 2 }] as never);
  const result = await ReportService.runReport(actor, "p-1", "velocity");
  expect(result.chartType).toBe("bar");
  expect((result.data as VelocityData).sprints[0]).toMatchObject({ points: 8 });
});

it("status breakdown always includes all four statuses with a total", async () => {
  repo.statusBreakdown.mockResolvedValue([
    { status: "TODO", count: 2 },
    { status: "DONE", count: 1 },
  ] as never);
  const result = await ReportService.runReport(actor, "p-1", "status-breakdown");
  const data = result.data as StatusBreakdownData;
  expect(data.total).toBe(3);
  expect(data.segments).toHaveLength(4);
  expect(data.segments.find((s) => s.status === "IN_REVIEW")!.count).toBe(0);
});

// One finished issue as the repository returns it (12_Metrics §5).
const finished = (startedDay: number | null, resolvedDay: number) => ({
  projectId: "p-1",
  teamId: null,
  assigned: true,
  startedAt: startedDay === null ? null : new Date(Date.UTC(2026, 6, startedDay)),
  resolvedAt: new Date(Date.UTC(2026, 6, resolvedDay)),
});

it("cycle time measures first In Progress → Resolved at and reports sample size", async () => {
  delivery.finishedIssues.mockResolvedValue([finished(1, 3)]);
  const result = await ReportService.runReport(actor, "p-1", "cycle-time");
  const data = result.data as CycleTimeData;
  expect(data.sampleSize).toBe(1);
  expect(data.averageDays).toBe(2);
});

it("cycle time gives the median and p85 beside the mean, and counts done issues it could not measure (A-10)", async () => {
  delivery.finishedIssues.mockResolvedValue([
    // 1, 2 and 9 days: mean 4, median 2, p85 9 (nearest rank 3 of 3).
    finished(1, 2),
    finished(1, 3),
    finished(1, 10),
    // Straight from To do: done, but not in the sample.
    finished(null, 5),
  ]);
  const data = (await ReportService.runReport(actor, "p-1", "cycle-time")).data as CycleTimeData;
  expect(data).toMatchObject({ averageDays: 4, medianDays: 2, p85Days: 9, sampleSize: 3, doneCount: 4 });
});

it("cycle time's median of an even sample is the middle pair's mean", async () => {
  delivery.finishedIssues.mockResolvedValue([finished(1, 2), finished(1, 5)]);
  const data = (await ReportService.runReport(actor, "p-1", "cycle-time")).data as CycleTimeData;
  expect(data.medianDays).toBe(2.5);
});

it("cycle time is null when nothing qualifies", async () => {
  delivery.finishedIssues.mockResolvedValue([]);
  const result = await ReportService.runReport(actor, "p-1", "cycle-time");
  expect((result.data as CycleTimeData).averageDays).toBeNull();
  expect((result.data as CycleTimeData)).toMatchObject({ medianDays: null, p85Days: null, doneCount: 0 });
});

it("cycle time reads the last windowDays whole UTC days, today included, and returns them for the list", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-27T15:00:00Z"));
  try {
    delivery.finishedIssues.mockResolvedValue([]);
    const data = (await ReportService.runReport(actor, "p-1", "cycle-time", { windowDays: "7" })).data as CycleTimeData;
    expect(data).toMatchObject({ windowDays: 7, completedFrom: "2026-12-21", completedTo: "2026-12-27" });
    expect(delivery.finishedIssues).toHaveBeenCalledWith(
      { kind: "project", projectId: "p-1" },
      new Date("2026-12-21T00:00:00Z"),
      new Date("2026-12-28T00:00:00Z"),
    );
  } finally {
    vi.useRealTimers();
  }
});

it("rejects an unknown report", async () => {
  await expect(ReportService.runReport(actor, "p-1", "nope")).rejects.toBeInstanceOf(NotFoundError);
});

it("treats a project outside the caller's org as absent (F-1)", async () => {
  projects.getContext.mockResolvedValue({
    id: "p-1",
    organizationId: "other-org",
    key: "P",
    name: "P",
    status: "ACTIVE",
  } as never);
  await expect(ReportService.runReport(actor, "p-1", "velocity")).rejects.toBeInstanceOf(
    NotFoundError,
  );
});

// --- Sprint burndown (ADR-0037) -------------------------------------------
// The replay arithmetic is covered in lib/burndown.test.ts; these pin the
// registry wiring — sprint selection, unit switching, and the states where a
// chart must NOT be drawn.

const sprint = (over: Record<string, unknown> = {}) => ({
  id: "s-1",
  name: "Sprint 12",
  status: "COMPLETED",
  startDate: new Date("2026-08-03T00:00:00.000Z"),
  endDate: new Date("2026-08-07T00:00:00.000Z"),
  ...over,
});

function burndown(result: Awaited<ReturnType<typeof ReportService.runReport>>) {
  return result.data as BurndownData;
}

it("burndown: says so plainly when no sprint has ever run", async () => {
  repo.burndownSprints.mockResolvedValue([] as never);
  repo.nextPlannedSprint.mockResolvedValue(null as never);

  const data = burndown(await ReportService.runReport(actor, "p-1", "burndown"));
  expect(data.series).toBeNull();
  expect(data.reason).toMatch(/no sprint has run/i);
  expect(data.reasonCode).toBe("NO_SPRINT");
  expect(repo.sprintCohort).not.toHaveBeenCalled();
});

it("burndown: before any sprint has run, names the next planned one (16b)", async () => {
  repo.burndownSprints.mockResolvedValue([] as never);
  repo.nextPlannedSprint.mockResolvedValue(
    sprint({ id: "s-9", name: "Sprint 1", status: "PLANNED", startDate: new Date("2026-12-07T00:00:00.000Z"), endDate: new Date("2026-12-18T00:00:00.000Z") }) as never,
  );
  repo.sprintIssueCount.mockResolvedValue(18 as never);

  const data = burndown(await ReportService.runReport(actor, "p-1", "burndown"));
  expect(data.series).toBeNull();
  expect(data.reasonCode).toBe("NOT_STARTED");
  expect(data.selectedSprintId).toBe("s-9");
  expect(data.sprintStatus).toBe("PLANNED");
  expect(data.startDate).toBe("2026-12-07");
  expect(data.endDate).toBe("2026-12-18");
  expect(data.issueCount).toBe(18);
  expect(data.sprints.map((s) => s.id)).toEqual(["s-9"]);
});

it("burndown: a planned sprint without dates says NO_DATES", async () => {
  repo.burndownSprints.mockResolvedValue([] as never);
  repo.nextPlannedSprint.mockResolvedValue(
    sprint({ id: "s-9", status: "PLANNED", startDate: null, endDate: null }) as never,
  );
  repo.sprintIssueCount.mockResolvedValue(0 as never);

  const data = burndown(await ReportService.runReport(actor, "p-1", "burndown"));
  expect(data.reasonCode).toBe("NO_DATES");
  expect(data.startDate).toBeNull();
});

it("burndown: returns the sprint's dates with the series", async () => {
  repo.burndownSprints.mockResolvedValue([sprint()] as never);
  repo.sprintCohort.mockResolvedValue([] as never);
  repo.statusHistory.mockResolvedValue([] as never);

  const data = burndown(await ReportService.runReport(actor, "p-1", "burndown"));
  expect(data.startDate).toBe("2026-08-03");
  expect(data.endDate).toBe("2026-08-07");
  expect(data.sprintStatus).toBe(sprint().status);
});

it("work-flow: scopes to a sprint in the project and offers the active one", async () => {
  repo.activeSprint.mockResolvedValue({ id: "s-1", name: "Sprint 24" } as never);
  repo.sprintInProject.mockResolvedValue({ id: "s-1", name: "Sprint 24" } as never);
  repo.workFlowRows.mockResolvedValue([
    { type: "BUG", stage: "IN_PROGRESS", sentBack: true, leftTodo: true, tracked: true, count: 2 },
    { type: "STORY", stage: "TODO", sentBack: false, leftTodo: false, tracked: false, count: 3 },
  ] as never);

  const result = await ReportService.runReport(actor, "p-1", "work-flow", { sprintId: "s-1" });
  expect(result.chartType).toBe("sankey");
  const data = result.data as WorkFlowData;
  expect(repo.workFlowRows).toHaveBeenCalledWith("p-1", "s-1");
  expect(data.sprint).toEqual({ id: "s-1", name: "Sprint 24" });
  expect(data.activeSprint).toEqual({ id: "s-1", name: "Sprint 24" });
  expect(data.total).toBe(5);
  expect(data.flows).toEqual([
    { type: "STORY", path: "NOT_STARTED", stage: "TODO", count: 3 },
    { type: "BUG", path: "SENT_BACK", stage: "IN_PROGRESS", count: 2 },
  ]);
});

it("work-flow: a sprint outside the project falls back to every live issue", async () => {
  repo.activeSprint.mockResolvedValue(null as never);
  repo.sprintInProject.mockResolvedValue(null as never);
  repo.workFlowRows.mockResolvedValue([] as never);

  const data = (await ReportService.runReport(actor, "p-1", "work-flow", { sprintId: "x" }))
    .data as WorkFlowData;
  expect(repo.workFlowRows).toHaveBeenCalledWith("p-1", null);
  expect(data.sprint).toBeNull();
  expect(data.total).toBe(0);
});

it("burndown: defaults to the first sprint offered and to points", async () => {
  repo.burndownSprints.mockResolvedValue([sprint(), sprint({ id: "s-2" })] as never);
  repo.sprintCohort.mockResolvedValue([
    { id: "a", status: "DONE", storyPoints: 3, estimateMinutes: 120 },
  ] as never);
  repo.statusHistory.mockResolvedValue([
    {
      entityId: "a",
      beforeData: { status: "TODO" },
      afterData: { status: "DONE" },
      createdAt: new Date("2026-08-05T10:00:00.000Z"),
    },
  ] as never);

  const data = burndown(await ReportService.runReport(actor, "p-1", "burndown"));
  expect(data.selectedSprintId).toBe("s-1");
  expect(data.unit).toBe("points");
  expect(data.series!.scope).toBe(3);
  // The start point, open days 3-4, done from the 5th.
  expect(data.series!.points.map((p) => p.remaining)).toEqual([3, 3, 3, 0, 0, 0]);
  expect(data.scopeTracking).toBe("NONE");
  expect(data.series!.committed).toBeNull();
});

it("burndown: honours the requested sprint and unit", async () => {
  repo.burndownSprints.mockResolvedValue([sprint(), sprint({ id: "s-2", name: "Sprint 13" })] as never);
  repo.sprintCohort.mockResolvedValue([
    { id: "a", status: "TODO", storyPoints: null, estimateMinutes: 90 },
  ] as never);
  repo.statusHistory.mockResolvedValue([] as never);

  const data = burndown(
    await ReportService.runReport(actor, "p-1", "burndown", { sprintId: "s-2", unit: "hours" }),
  );
  expect(data.selectedSprintId).toBe("s-2");
  expect(data.sprintName).toBe("Sprint 13");
  expect(data.unit).toBe("hours");
  expect(data.series!.scope).toBe(90); // minutes; the axis formats them
});

it("burndown: falls back rather than erroring on an unknown sprint id", async () => {
  repo.burndownSprints.mockResolvedValue([sprint()] as never);
  repo.sprintCohort.mockResolvedValue([] as never);
  repo.statusHistory.mockResolvedValue([] as never);

  const data = burndown(
    await ReportService.runReport(actor, "p-1", "burndown", { sprintId: "not-mine" }),
  );
  expect(data.selectedSprintId).toBe("s-1");
});

it("burndown: ignores an unrecognised unit instead of drawing nothing", async () => {
  repo.burndownSprints.mockResolvedValue([sprint()] as never);
  repo.sprintCohort.mockResolvedValue([
    { id: "a", status: "TODO", storyPoints: 2, estimateMinutes: null },
  ] as never);
  repo.statusHistory.mockResolvedValue([] as never);

  const data = burndown(
    await ReportService.runReport(actor, "p-1", "burndown", { unit: "bananas" }),
  );
  expect(data.unit).toBe("points");
  expect(data.series!.scope).toBe(2);
});

it("burndown: carries the honesty counters through to the DTO", async () => {
  repo.burndownSprints.mockResolvedValue([sprint()] as never);
  repo.sprintCohort.mockResolvedValue([
    { id: "a", status: "DONE", storyPoints: null, estimateMinutes: null },
    { id: "b", status: "TODO", storyPoints: 5, estimateMinutes: 60 },
  ] as never);
  repo.statusHistory.mockResolvedValue([] as never);

  const data = burndown(await ReportService.runReport(actor, "p-1", "burndown"));
  expect(data.issueCount).toBe(2);
  expect(data.unsized).toBe(1); // "a" has no story points
  expect(data.untrackedDone).toBe(1); // "a" is Done with no recorded transition
});

it("burndown: refuses to plot a sprint with no dates", async () => {
  repo.burndownSprints.mockResolvedValue([
    sprint({ startDate: null, endDate: null }),
  ] as never);

  const data = burndown(await ReportService.runReport(actor, "p-1", "burndown"));
  expect(data.series).toBeNull();
  expect(data.reason).toMatch(/no start and end date/i);
});

// --- Committed scope (ADR-0091) ---------------------------------------------

it("burndown: a sprint with recorded scope starts from what was committed and ends at what carried over", async () => {
  repo.burndownSprints.mockResolvedValue([
    sprint({ completedAt: new Date("2026-08-07T16:00:00.000Z") }),
  ] as never);
  scopeRepo.scopeRecord.mockResolvedValue({
    takenAt: new Date("2026-08-03T09:00:00.000Z"),
    late: false,
    completedAt: new Date("2026-08-07T16:00:00.000Z"),
    rows: [
      { issueId: "a", committed: true, storyPoints: 3, estimateMinutes: null, outcome: "DONE" },
      { issueId: "b", committed: true, storyPoints: 10, estimateMinutes: null, outcome: "CARRIED_OVER" },
    ],
  } as never);
  scopeRepo.membershipChanges.mockResolvedValue([] as never);
  scopeRepo.currentMemberIds.mockResolvedValue(["a"] as never);
  scopeRepo.scopeIssues.mockResolvedValue([
    { id: "a", status: "DONE", storyPoints: 3, estimateMinutes: null, createdAt: new Date("2026-07-01"), deletedAt: null, sprintId: "s-1" },
    { id: "b", status: "TODO", storyPoints: 10, estimateMinutes: null, createdAt: new Date("2026-07-01"), deletedAt: null, sprintId: null },
  ] as never);
  repo.statusHistory.mockResolvedValue([
    { entityId: "a", beforeData: { status: "TODO" }, afterData: { status: "DONE" }, createdAt: new Date("2026-08-05T10:00:00.000Z") },
  ] as never);

  const data = burndown(await ReportService.runReport(actor, "p-1", "burndown"));
  expect(data.scopeTracking).toBe("AT_START");
  expect(data.series).toMatchObject({ scope: 13, committed: 13, added: 0, removed: 0, carriedOver: 10 });
  expect(data.series!.points.map((p) => p.remaining)).toEqual([13, 13, 13, 10, 10, 10]);
  expect(repo.sprintCohort).not.toHaveBeenCalled();
});

it("burndown: names the day a late snapshot was taken", async () => {
  repo.burndownSprints.mockResolvedValue([sprint({ status: "ACTIVE" })] as never);
  scopeRepo.scopeRecord.mockResolvedValue({
    takenAt: new Date("2026-08-05T12:00:00.000Z"),
    late: true,
    completedAt: null,
    rows: [{ issueId: "a", committed: true, storyPoints: 2, estimateMinutes: null, outcome: null }],
  } as never);
  scopeRepo.membershipChanges.mockResolvedValue([] as never);
  scopeRepo.currentMemberIds.mockResolvedValue(["a"] as never);
  scopeRepo.scopeIssues.mockResolvedValue([
    { id: "a", status: "TODO", storyPoints: 2, estimateMinutes: null, createdAt: new Date("2026-07-01"), deletedAt: null, sprintId: "s-1" },
  ] as never);
  repo.statusHistory.mockResolvedValue([] as never);

  const data = burndown(await ReportService.runReport(actor, "p-1", "burndown"));
  expect(data.scopeTracking).toBe("LATE");
  expect(data.scopeRecordedOn).toBe("2026-08-05");
});

it("velocity: committed vs completed and carry-over from the scope rows; v1 sprints keep their figure", async () => {
  repo.completedSprintVelocity.mockResolvedValue([
    { id: "old", name: "S0", completedAt: null, scopeSnapshotAt: null, scopeSnapshotLate: false, points: 5, issues: 1 },
    { id: "s1", name: "S1", completedAt: new Date("2026-12-20"), scopeSnapshotAt: new Date("2026-12-07"), scopeSnapshotLate: false, points: 99, issues: 9 },
  ] as never);
  scopeRepo.outcomesBySprint.mockResolvedValue([
    { sprintId: "s1", committed: true, outcome: "DONE", _sum: { storyPoints: 3 }, _count: { _all: 1 } },
    { sprintId: "s1", committed: true, outcome: "CARRIED_OVER", _sum: { storyPoints: 10 }, _count: { _all: 2 } },
  ] as never);

  const data = (await ReportService.runReport(actor, "p-1", "velocity")).data as VelocityData;
  expect(scopeRepo.outcomesBySprint).toHaveBeenCalledWith(["s1"]);
  expect(data.sprints[0]).toMatchObject({ name: "S0", points: 5, committedPoints: null, scopeTracking: "NONE" });
  expect(data.sprints[1]).toMatchObject({
    name: "S1",
    points: 3,
    committedPoints: 13,
    carriedOverPoints: 10,
    carriedOverIssues: 2,
    scopeTracking: "AT_START",
    completedAt: "2026-12-20T00:00:00.000Z",
  });
});

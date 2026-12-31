import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

// No timesheet policy: the organization's clock is UTC (ADR-0095).
vi.mock("@/shared/lib/org-day.repository", () => ({
  OrgDayRepository: { policyZones: async () => [] },
}));
vi.mock("@/features/workload/repositories/workload.repository", () => ({
  WorkloadRepository: {
    workingWeek: vi.fn(),
    teamsWithCounts: vi.fn(),
    findTeam: vi.fn(),
    teamMembers: vi.fn(),
    openIssuesForUsers: vi.fn(),
    openIssuesForCell: vi.fn(),
    openColumnIssuesForUsers: vi.fn(),
    openColumnIssuesInProject: vi.fn(),
    loggedByIssue: vi.fn(),
    openIssuesForUserDetailed: vi.fn(),
    openEstimatesForUser: vi.fn(),
    ledProjects: vi.fn(),
    leadsAnyProject: vi.fn(),
    projectMembers: vi.fn(),
    activeUsersByIds: vi.fn(),
    personInProject: vi.fn(),
    openAssignedIssuesInProject: vi.fn(),
    unassignedBySprint: vi.fn(),
  },
}));
// The real people-visibility rule runs (ADR-0096); only its reads are faked.
vi.mock("@/features/authorization/repositories/people-visibility.repository", () => ({
  PeopleVisibilityRepository: { hierarchyRows: vi.fn(), memberIdsOfTeams: vi.fn(), userInOrg: vi.fn() },
}));
vi.mock("@/features/authorization/services/management-view-audit.service", () => ({
  ManagementViewAudit: { record: vi.fn() },
}));

import { WorkloadRepository } from "@/features/workload/repositories/workload.repository";
import { PeopleVisibilityRepository } from "@/features/authorization/repositories/people-visibility.repository";
import { ManagementViewAudit } from "@/features/authorization/services/management-view-audit.service";
import { WorkloadService } from "./workload.service";
import { NotFoundError, ValidationError } from "@/shared/lib/errors";

const repo = vi.mocked(WorkloadRepository);
const vis = vi.mocked(PeopleVisibilityRepository);
const audit = vi.mocked(ManagementViewAudit);

// The teams mgr-1 manages, as hierarchy rows the rule walks.
const managesTeams = (...ids: string[]) =>
  vis.hierarchyRows.mockResolvedValue(
    ids.map((id) => ({ id, name: id, parentTeamId: null, managerId: "mgr-1" })) as never,
  );

const admin: Actor = { userId: "admin-1", orgRole: "ADMIN", organizationId: "org-1" };
const manager: Actor = { userId: "mgr-1", orgRole: "MEMBER", organizationId: "org-1" };
const member: Actor = { userId: "u-9", orgRole: "MEMBER", organizationId: "org-1" };

const team = (id: string, name: string, memberships = 2) =>
  ({ id, name, _count: { memberships } }) as never;
const user = (id: string, name: string) =>
  ({ user: { id, name, email: `${id}@x.com`, avatarUrl: null } }) as never;

// Every open issue belongs to a project — the query selects it, and project
// balance (BR-16) regroups by it. Tests that are not about projects put
// everything in one.
const ALPHA = { id: "p1", key: "A", name: "Alpha" };
const BETA = { id: "p2", key: "B", name: "Beta" };

beforeEach(() => {
  vi.clearAllMocks();
  repo.workingWeek.mockResolvedValue({ workingMinutesPerDay: 480, workingDaysPerWeek: 5 } as never);
  repo.teamsWithCounts.mockResolvedValue([team("t1", "Payments")] as never);
  repo.teamMembers.mockResolvedValue([] as never);
  repo.openIssuesForUsers.mockResolvedValue([] as never);
  repo.loggedByIssue.mockResolvedValue([] as never);
  managesTeams("t1");
  vis.memberIdsOfTeams.mockResolvedValue([] as never);
  vis.userInOrg.mockResolvedValue({ id: "u1" } as never);
  repo.ledProjects.mockResolvedValue([] as never);
  repo.leadsAnyProject.mockResolvedValue(null as never);
  repo.unassignedBySprint.mockResolvedValue([] as never);
});

describe("scope (BR-8)", () => {
  it("gives a non-manager, non-admin an empty scope rather than an error", async () => {
    managesTeams();
    const res = await WorkloadService.getWorkload(member);
    expect(res.teams).toEqual([]);
    expect(res.rows).toEqual([]);
    expect(res.totals.people).toBe(0);
    expect(repo.teamsWithCounts).not.toHaveBeenCalled();
  });

  it("scopes a manager to the teams they manage", async () => {
    managesTeams("t1", "t2");
    await WorkloadService.getWorkload(manager);
    expect(repo.teamsWithCounts).toHaveBeenCalledWith("org-1", ["t1", "t2"]);
  });

  it("gives an org admin every team in the org (no team filter)", async () => {
    await WorkloadService.getWorkload(admin);
    expect(repo.teamsWithCounts).toHaveBeenCalledWith("org-1", undefined);
    expect(vis.hierarchyRows).not.toHaveBeenCalled();
  });

  it("404s a team outside the caller's scope (BR-9)", async () => {
    await expect(WorkloadService.getWorkload(manager, { teamId: "other-team" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("defaults to the LARGEST team in scope, not the alphabetically first (BR-12)", async () => {
    repo.teamsWithCounts.mockResolvedValue([
      team("t1", "Core Services", 1), // sorts first, but nearly empty
      team("t2", "Mobile Squad", 17),
    ] as never);
    const res = await WorkloadService.getWorkload(manager);
    expect(res.selectedTeamId).toBe("t2");
  });

  it("still honours an explicitly requested team", async () => {
    repo.teamsWithCounts.mockResolvedValue([
      team("t1", "Core Services", 1),
      team("t2", "Mobile Squad", 17),
    ] as never);
    const res = await WorkloadService.getWorkload(manager, { teamId: "t1" });
    expect(res.selectedTeamId).toBe("t1");
  });
});

describe("aggregation (BR-1..BR-6)", () => {
  beforeEach(() => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana"), user("u2", "Bo")] as never);
  });

  it("computes remaining effort net of logged time, per person", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 480, project: ALPHA },
      { id: "i2", assigneeId: "u1", estimateMinutes: 120, project: ALPHA },
      { id: "i3", assigneeId: "u2", estimateMinutes: 60, project: ALPHA },
    ] as never);
    repo.loggedByIssue.mockResolvedValue([
      { issueId: "i1", _sum: { minutes: 180 } },
    ] as never);

    const res = await WorkloadService.getWorkload(manager);
    const ana = res.rows.find((r) => r.userId === "u1")!;
    const bo = res.rows.find((r) => r.userId === "u2")!;

    expect(ana.remainingMinutes).toBe(420); // (480-180) + 120
    expect(ana.estimatedMinutes).toBe(600);
    expect(ana.loggedMinutes).toBe(180);
    expect(ana.openIssues).toBe(2);
    expect(bo.remainingMinutes).toBe(60);
  });

  it("counts unestimated issues without inventing effort (BR-4)", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: null, project: ALPHA },
      { id: "i2", assigneeId: "u1", estimateMinutes: null, project: ALPHA },
    ] as never);

    const res = await WorkloadService.getWorkload(manager);
    const ana = res.rows.find((r) => r.userId === "u1")!;
    expect(ana.openIssues).toBe(2);
    expect(ana.unestimated).toBe(2);
    expect(ana.remainingMinutes).toBe(0);
    expect(ana.status).toBe("LIGHT"); // open work, but nothing measurable — not idle
  });

  it("clamps an overrun to zero rather than crediting negative load", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 60, project: ALPHA },
    ] as never);
    repo.loggedByIssue.mockResolvedValue([
      { issueId: "i1", _sum: { minutes: 600 } },
    ] as never);

    const res = await WorkloadService.getWorkload(manager);
    expect(res.rows.find((r) => r.userId === "u1")!.remainingMinutes).toBe(0);
  });

  it("reports a member with no open issues as IDLE", async () => {
    const res = await WorkloadService.getWorkload(manager);
    expect(res.rows.every((r) => r.status === "IDLE")).toBe(true);
    expect(res.totals.idle).toBe(2);
  });

  it("sorts most-loaded first and totals the team (BR-10)", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u2", estimateMinutes: 6000, project: ALPHA },
      { id: "i2", assigneeId: "u1", estimateMinutes: 60, project: ALPHA },
    ] as never);

    const res = await WorkloadService.getWorkload(manager);
    expect(res.rows.map((r) => r.userId)).toEqual(["u2", "u1"]);
    expect(res.totals.openIssues).toBe(2);
    expect(res.totals.remainingMinutes).toBe(6060);
    expect(res.totals.overloaded).toBe(1); // 6000m = 2.5 weeks
  });

  it("skips the work-log query entirely when the team has no open issues", async () => {
    await WorkloadService.getWorkload(manager);
    expect(repo.loggedByIssue).not.toHaveBeenCalled();
  });
});

// ── Project balance (BR-16) ─────────────────────────────────────────────────
// A regrouping of the same issues, so the tests that matter are the ones that
// pin it to the rows: the same effort, split a different way.

describe("project balance (BR-16)", () => {
  beforeEach(() => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana"), user("u2", "Bo")] as never);
  });

  it("regroups the same effort by project without inventing or losing any", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 600, project: ALPHA },
      { id: "i2", assigneeId: "u2", estimateMinutes: 300, project: ALPHA },
      { id: "i3", assigneeId: "u1", estimateMinutes: 120, project: BETA },
    ] as never);
    repo.loggedByIssue.mockResolvedValue([{ issueId: "i1", _sum: { minutes: 100 } }] as never);

    const res = await WorkloadService.getWorkload(manager);

    const summed = res.projects.reduce((n, p) => n + p.remainingMinutes, 0);
    expect(summed).toBe(res.totals.remainingMinutes);
    // And each project's segments sum to that project (acceptance 19).
    for (const project of res.projects) {
      expect(project.segments.reduce((n, s) => n + s.minutes, 0)).toBe(project.remainingMinutes);
    }
  });

  it("sorts by remaining effort, heaviest project first", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 120, project: ALPHA },
      { id: "i2", assigneeId: "u2", estimateMinutes: 900, project: BETA },
    ] as never);

    const res = await WorkloadService.getWorkload(manager);
    expect(res.projects.map((p) => p.key)).toEqual(["B", "A"]);
  });

  it("counts distinct people per project and spreads the queue across them", async () => {
    // 4800 minutes in Alpha across two people = 2400 each = exactly one week.
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 2400, project: ALPHA },
      { id: "i2", assigneeId: "u2", estimateMinutes: 2400, project: ALPHA },
      { id: "i3", assigneeId: "u1", estimateMinutes: 480, project: BETA },
    ] as never);

    const res = await WorkloadService.getWorkload(manager);
    const alpha = res.projects.find((p) => p.key === "A")!;
    const beta = res.projects.find((p) => p.key === "B")!;

    expect(alpha.people).toBe(2);
    expect(alpha.weeksPerPerson).toBe(1);
    expect(beta.people).toBe(1);
    expect(beta.weeksPerPerson).toBe(0.2); // 480 / 2400
  });

  // Acceptance 20 — the mirror of BR-4. A project must not disappear because
  // nobody has estimated its work; that is precisely the blind spot the
  // coverage banner exists to warn about.
  it("keeps a project whose open work is entirely unestimated", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 600, project: ALPHA },
      { id: "i2", assigneeId: "u2", estimateMinutes: null, project: BETA },
      { id: "i3", assigneeId: "u2", estimateMinutes: null, project: BETA },
    ] as never);

    const res = await WorkloadService.getWorkload(manager);
    const beta = res.projects.find((p) => p.key === "B")!;

    expect(beta.remainingMinutes).toBe(0);
    expect(beta.openIssues).toBe(2);
    expect(beta.unestimated).toBe(2);
    // Still counted as a person on the project, so the divisor is honest.
    expect(beta.people).toBe(1);
    expect(beta.weeksPerPerson).toBe(0);
  });

  it("labels each segment with the person's team-wide band, not a per-project one", async () => {
    // Bo is overloaded overall (6000m = 2.5 wk), but holds only a sliver here.
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u2", estimateMinutes: 5940, project: BETA },
      { id: "i2", assigneeId: "u2", estimateMinutes: 60, project: ALPHA },
      { id: "i3", assigneeId: "u1", estimateMinutes: 60, project: ALPHA },
    ] as never);

    const res = await WorkloadService.getWorkload(manager);
    const alpha = res.projects.find((p) => p.key === "A")!;
    const bo = alpha.segments.find((s) => s.userId === "u2")!;

    expect(bo.status).toBe("OVERLOADED");
    expect(bo.minutes).toBe(60);
  });

  it("is empty when the team has no open work at all", async () => {
    const res = await WorkloadService.getWorkload(manager);
    expect(res.projects).toEqual([]);
  });
});

describe("the organization's working week drives the bands (ADR-0034 amendment)", () => {
  beforeEach(() => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana")] as never);
    // 6000 minutes = 100 hours queued.
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 6000, project: ALPHA },
    ] as never);
  });

  it("calls 100h overloaded at a 40-hour week", async () => {
    const res = await WorkloadService.getWorkload(manager);
    expect(res.rows[0]!.weeksOfWork).toBe(2.5);
    expect(res.rows[0]!.status).toBe("OVERLOADED");
    expect(res.workingWeek.label).toBe("8h × 5 days = 40h week");
  });

  it("calls the SAME 100h balanced at a 6-day, 8-hour company", async () => {
    repo.workingWeek.mockResolvedValue({
      workingMinutesPerDay: 480,
      workingDaysPerWeek: 6,
    } as never);
    const res = await WorkloadService.getWorkload(manager);
    expect(res.rows[0]!.weeksOfWork).toBe(2.1); // 6000 / 2880
    expect(res.workingWeek.weeklyMinutes).toBe(2880);
  });

  it("reports a 9-hour, 5-day week", async () => {
    repo.workingWeek.mockResolvedValue({
      workingMinutesPerDay: 540,
      workingDaysPerWeek: 5,
    } as never);
    const res = await WorkloadService.getWorkload(manager);
    expect(res.workingWeek.label).toBe("9h × 5 days = 45h week");
    expect(res.rows[0]!.weeksOfWork).toBe(2.2); // 6000 / 2700
  });

  it("falls back to a 40-hour week when the org row is unreadable", async () => {
    repo.workingWeek.mockResolvedValue(null as never);
    const res = await WorkloadService.getWorkload(manager);
    expect(res.workingWeek.weeklyMinutes).toBe(2400);
  });
});

describe("drill-in scope (BR-11)", () => {
  beforeEach(() => {
    vis.userInOrg.mockResolvedValue({ id: "u1" } as never);
    vis.memberIdsOfTeams.mockResolvedValue([{ userId: "u1" }] as never);
    repo.openEstimatesForUser.mockResolvedValue([] as never);
    repo.openIssuesForUserDetailed.mockResolvedValue([] as never);
  });

  it("allows a manager to see a person inside their scope, and audits it (ADR-0096 §4)", async () => {
    await expect(WorkloadService.getUserIssues(manager, "u1")).resolves.toEqual([]);
    expect(audit.record).toHaveBeenCalledWith(manager, "u1", "WORKLOAD");
  });

  it("lets a manager see a person in a team below theirs (ADR-0032)", async () => {
    vis.hierarchyRows.mockResolvedValue([
      { id: "t1", name: "Eng", parentTeamId: null, managerId: "mgr-1" },
      { id: "t2", name: "Payments", parentTeamId: "t1", managerId: "other" },
    ] as never);
    vis.memberIdsOfTeams.mockResolvedValue([{ userId: "u1" }] as never);
    await expect(WorkloadService.getUserIssues(manager, "u1")).resolves.toEqual([]);
    expect(vis.memberIdsOfTeams).toHaveBeenCalledWith(["t1", "t2"]);
  });

  it("404s a person outside the manager's scope", async () => {
    vis.memberIdsOfTeams.mockResolvedValue([{ userId: "someone-else" }] as never);
    await expect(WorkloadService.getUserIssues(manager, "u1")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("404s a person in another organization even for an admin (F-1)", async () => {
    vis.userInOrg.mockResolvedValue(null as never);
    await expect(WorkloadService.getUserIssues(admin, "outsider")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("lets anyone see their own work without a team", async () => {
    managesTeams();
    await expect(WorkloadService.getUserIssues(member, member.userId)).resolves.toEqual([]);
    expect(vis.userInOrg).not.toHaveBeenCalled();
  });

  it("orders issues by remaining effort, most first", async () => {
    repo.openEstimatesForUser.mockResolvedValue([
      { id: "i1", estimateMinutes: 60 },
      { id: "i2", estimateMinutes: 900 },
    ] as never);
    repo.openIssuesForUserDetailed.mockResolvedValue([
      {
        id: "i1", key: "A-1", title: "small", type: "TASK", status: "TODO", priority: "LOW",
        dueDate: null, estimateMinutes: 60, project: { id: "p1", key: "A", name: "Alpha" },
      },
      {
        id: "i2", key: "A-2", title: "big", type: "TASK", status: "TODO", priority: "LOW",
        dueDate: null, estimateMinutes: 900, project: { id: "p1", key: "A", name: "Alpha" },
      },
    ] as never);
    repo.loggedByIssue.mockResolvedValue([] as never);

    const res = await WorkloadService.getUserIssues(manager, "u1");
    expect(res.map((i) => i.key)).toEqual(["A-2", "A-1"]);
    expect(res[0]!.remainingMinutes).toBe(900);
  });
});

// ── The time-phased grid (ADR-0035) ─────────────────────────────────────────
// The chain and the spreading maths are covered in features/scheduling; these
// pin the wiring: which column an issue lands in, that inference is marked, and
// the invariant that the grid never invents or drops a minute.

describe("time-phased grid (BR-13, ADR-0035)", () => {
  // A Thursday. Horizon: Aug 3–7, Aug 10–14, Aug 17–21, Aug 24–28.
  const NOW = new Date("2026-08-06T09:00:00.000Z");
  const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  const issue = (over: Record<string, unknown>) => ({
    assigneeId: "u1",
    estimateMinutes: null,
    dueDate: null,
    sprint: null,
    project: ALPHA,
    ...over,
  });

  beforeEach(() => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana")] as never);
  });

  const gridRow = async () => {
    const res = await WorkloadService.getWorkload(manager, {}, NOW);
    return { grid: res.grid, row: res.grid.rows.find((r) => r.userId === "u1")!, res };
  };

  it("labels columns with real dates, not '+2 wk'", async () => {
    const { grid } = await gridRow();
    expect(grid.weeks.map((w) => w.label)).toEqual([
      "Aug 3–7",
      "Aug 10–14",
      "Aug 17–21",
      "Aug 24–28",
    ]);
    expect(grid.weeks.filter((w) => w.isCurrent)).toHaveLength(1);
    expect(grid.weeks[0]!.isCurrent).toBe(true);
  });

  it("spreads a due date across the weeks from today, rather than spiking in the due week", async () => {
    // Due Fri 21 Aug: 12 working days from today, so the effort reaches three
    // columns instead of landing entirely in the third.
    repo.openIssuesForUsers.mockResolvedValue([
      issue({ id: "i1", estimateMinutes: 1200, dueDate: utc("2026-08-21") }),
    ] as never);

    const { row } = await gridRow();
    expect(row.weeks.map((w) => w.minutes)).toEqual([200, 500, 500, 0]);
    expect(row.weeks.every((w) => !w.inferred)).toBe(true);
  });

  it("falls back to the sprint window and marks the cells as inferred", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      issue({
        id: "i1",
        estimateMinutes: 1000,
        sprint: { startDate: utc("2026-08-03"), endDate: utc("2026-08-14") },
      }),
    ] as never);

    const { grid, row } = await gridRow();
    // The sprint started Monday but three of its days have gone: today through
    // Friday is 2 days, next week 5.
    expect(row.weeks.map((w) => w.minutes)).toEqual([286, 714, 0, 0]);
    expect(row.weeks[0]!.inferred).toBe(true);
    expect(grid.hasInferred).toBe(true);
  });

  it("prefers the issue's own due date over its sprint's window", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      issue({
        id: "i1",
        estimateMinutes: 600,
        dueDate: utc("2026-08-07"),
        sprint: { startDate: utc("2026-08-03"), endDate: utc("2026-08-28") },
      }),
    ] as never);

    const { row } = await gridRow();
    expect(row.weeks.map((w) => w.minutes)).toEqual([600, 0, 0, 0]);
    expect(row.weeks[0]!.inferred).toBe(false);
  });

  it("puts a missed due date in Overdue and shows the column", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      issue({ id: "i1", estimateMinutes: 300, dueDate: utc("2026-07-30") }),
    ] as never);

    const { grid, row } = await gridRow();
    expect(row.overdue.minutes).toBe(300);
    expect(row.weeks.every((w) => w.minutes === 0)).toBe(true);
    expect(grid.hasOverdue).toBe(true);
  });

  it("hides the Overdue column when nothing is late", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      issue({ id: "i1", estimateMinutes: 300, dueDate: utc("2026-08-14") }),
    ] as never);

    const { grid } = await gridRow();
    expect(grid.hasOverdue).toBe(false);
  });

  it("carries effort past the horizon into Later instead of dropping it", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      issue({ id: "i1", estimateMinutes: 1000, dueDate: utc("2026-11-30") }),
    ] as never);

    const { grid, row } = await gridRow();
    expect(row.later.minutes).toBeGreaterThan(0);
    expect(grid.hasLater).toBe(true);
  });

  it("puts work with no dates anywhere in Unscheduled, with no percentage", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      issue({ id: "i1", estimateMinutes: 900 }),
    ] as never);

    const { grid, row } = await gridRow();
    expect(row.unscheduledMinutes).toBe(900);
    expect(row.weeks.every((w) => w.minutes === 0)).toBe(true);
    expect(grid.hasOverdue).toBe(false);
    expect(grid.hasLater).toBe(false);
  });

  it("measures this week against the working days left, not a whole week (A-16)", async () => {
    // Thursday: 40 hours due Friday has two working days to fit into. That is
    // 250% of what is left, which "100% of a week" hid.
    repo.openIssuesForUsers.mockResolvedValue([
      issue({ id: "i1", estimateMinutes: 2400, dueDate: utc("2026-08-07") }),
    ] as never);

    const { grid, row } = await gridRow();
    expect(grid.weeklyCapacityMinutes).toBe(2400);
    expect(grid.weeks[0]!.capacityMinutes).toBe(960);
    expect(row.weeks[0]!.percentOfCapacity).toBe(250);
  });

  it("colours a later week by share of the person's whole weekly capacity", async () => {
    // Due next Friday: Thu, Fri this week, then all five next week — 7 days.
    repo.openIssuesForUsers.mockResolvedValue([
      issue({ id: "i1", estimateMinutes: 2800, dueDate: utc("2026-08-14") }),
    ] as never);

    const { grid, row } = await gridRow();
    expect(grid.weeks[1]!.capacityMinutes).toBe(2400);
    expect(row.weeks[1]!.minutes).toBe(2000);
    expect(row.weeks[1]!.percentOfCapacity).toBe(83);
    // This week's 800 minutes are of Thursday and Friday's 960.
    expect(row.weeks[0]!.percentOfCapacity).toBe(83);
  });

  it("rescales those percentages for a six-day company", async () => {
    repo.workingWeek.mockResolvedValue({
      workingMinutesPerDay: 480,
      workingDaysPerWeek: 6,
    } as never);
    repo.openIssuesForUsers.mockResolvedValue([
      issue({ id: "i1", estimateMinutes: 2400, dueDate: utc("2026-08-07") }),
    ] as never);

    const { grid, row } = await gridRow();
    // Thursday to Saturday are left in a six-day week: 2400 of 1440 minutes.
    expect(grid.weeks[0]!.capacityMinutes).toBe(1440);
    expect(row.weeks[0]!.percentOfCapacity).toBe(167);
    expect(grid.weeks[1]!.capacityMinutes).toBe(2880);
  });

  it("never invents or drops a minute — the row sums to the list's number", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      issue({ id: "i1", estimateMinutes: 1234, dueDate: utc("2026-08-21") }),
      issue({ id: "i2", estimateMinutes: 777, dueDate: utc("2026-07-01") }),
      issue({ id: "i3", estimateMinutes: 999 }),
      issue({ id: "i4", estimateMinutes: 5000, dueDate: utc("2027-01-15") }),
      issue({
        id: "i5",
        estimateMinutes: 640,
        sprint: { startDate: utc("2026-08-10"), endDate: utc("2026-08-21") },
      }),
      issue({ id: "i6", estimateMinutes: null, dueDate: utc("2026-08-12") }),
    ] as never);
    repo.loggedByIssue.mockResolvedValue([{ issueId: "i1", _sum: { minutes: 34 } }] as never);

    const { row, res } = await gridRow();
    const cells =
      row.overdue.minutes +
      row.weeks.reduce((a, w) => a + w.minutes, 0) +
      row.later.minutes +
      row.unscheduledMinutes;

    expect(cells).toBe(row.totalMinutes);
    expect(row.totalMinutes).toBe(res.rows.find((r) => r.userId === "u1")!.remainingMinutes);
    expect(row.totalMinutes).toBe(1200 + 777 + 999 + 5000 + 640);
  });

  it("keeps the grid in the same order as the list, so the toggle doesn't shuffle", async () => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana"), user("u2", "Bo")] as never);
    repo.openIssuesForUsers.mockResolvedValue([
      issue({ id: "i1", assigneeId: "u1", estimateMinutes: 60 }),
      issue({ id: "i2", assigneeId: "u2", estimateMinutes: 6000 }),
    ] as never);

    const res = await WorkloadService.getWorkload(manager, {}, NOW);
    expect(res.grid.rows.map((r) => r.userId)).toEqual(res.rows.map((r) => r.userId));
    expect(res.grid.rows.map((r) => r.userId)).toEqual(["u2", "u1"]);
  });

  it("still returns week columns for a team with no members", async () => {
    repo.teamMembers.mockResolvedValue([] as never);
    const res = await WorkloadService.getWorkload(manager, {}, NOW);
    expect(res.grid.weeks).toHaveLength(4);
    expect(res.grid.rows).toEqual([]);
  });
});

describe("getMyQueue (Home, 02_home.md BR-17)", () => {
  it("totals the caller's own remaining effort with the team view's definitions", async () => {
    // 40h week. 30h + 50h estimated, 10h already logged on the second: 70h left.
    repo.openEstimatesForUser.mockResolvedValue([
      { id: "i1", estimateMinutes: 30 * 60 },
      { id: "i2", estimateMinutes: 50 * 60 },
      { id: "i3", estimateMinutes: null },
    ] as never);
    repo.loggedByIssue.mockResolvedValue([{ issueId: "i2", _sum: { minutes: 10 * 60 } }] as never);
    managesTeams();

    const q = await WorkloadService.getMyQueue(member);
    expect(q).toMatchObject({
      openIssues: 3,
      unestimated: 1,
      remainingMinutes: 70 * 60,
      weeksOfWork: 1.8,
      status: "BALANCED",
      truncated: false,
      canViewTeam: false,
    });
    expect(repo.openEstimatesForUser).toHaveBeenCalledWith("u-9", "org-1", expect.any(Number));
  });

  it("is idle, with no logged-time read, when nothing is open", async () => {
    repo.openEstimatesForUser.mockResolvedValue([] as never);
    const q = await WorkloadService.getMyQueue(manager);
    expect(q.status).toBe("IDLE");
    expect(repo.loggedByIssue).not.toHaveBeenCalled();
    // A manager can open the team page; Home links to it.
    expect(q.canViewTeam).toBe(true);
  });
});

// ── Audit fixes, 2026-12-27 (21_workload v3.1) ──────────────────────────────

describe("bands from unrounded weeks (BR-6)", () => {
  beforeEach(() => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana")] as never);
  });

  it("is Overloaded just past two weeks, though the figure rounds to 2.0", async () => {
    // 81h of a 40h week is 2.025 weeks: shown as 2.0, but over the line.
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 81 * 60, project: ALPHA },
    ] as never);
    const res = await WorkloadService.getWorkload(manager);
    expect(res.rows[0]!.weeksOfWork).toBe(2);
    expect(res.rows[0]!.status).toBe("OVERLOADED");
  });

  it("is still Balanced at exactly two weeks", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 80 * 60, project: ALPHA },
    ] as never);
    const res = await WorkloadService.getWorkload(manager);
    expect(res.rows[0]!.status).toBe("BALANCED");
  });

  it("is Light just under half a week, though the figure rounds to 0.5", async () => {
    // 19h is 0.475 weeks: shown as 0.5, still under the line.
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 19 * 60, project: ALPHA },
    ] as never);
    const res = await WorkloadService.getWorkload(manager);
    expect(res.rows[0]!.weeksOfWork).toBe(0.5);
    expect(res.rows[0]!.status).toBe("LIGHT");
  });
});

describe("estimated vs logged, and points (BR-20)", () => {
  beforeEach(() => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana"), user("u2", "Bo")] as never);
  });

  it("leaves time logged on an unestimated issue out of logged", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 600, storyPoints: 5, project: ALPHA },
      { id: "i2", assigneeId: "u1", estimateMinutes: null, storyPoints: 3, project: ALPHA },
      { id: "i3", assigneeId: "u2", estimateMinutes: 60, storyPoints: null, project: BETA },
    ] as never);
    repo.loggedByIssue.mockResolvedValue([
      { issueId: "i1", _sum: { minutes: 120 } },
      { issueId: "i2", _sum: { minutes: 300 } },
    ] as never);

    const res = await WorkloadService.getWorkload(manager);
    const ana = res.rows.find((r) => r.userId === "u1")!;
    expect(ana.estimatedMinutes).toBe(600);
    expect(ana.loggedMinutes).toBe(120);
    expect(ana.points).toBe(8);
    expect(res.rows.find((r) => r.userId === "u2")!.points).toBe(0);
    expect(res.totals.points).toBe(8);
  });

  it("counts an overrun's whole log, though it adds nothing to remaining", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 60, project: ALPHA },
    ] as never);
    repo.loggedByIssue.mockResolvedValue([{ issueId: "i1", _sum: { minutes: 90 } }] as never);
    const res = await WorkloadService.getWorkload(manager);
    const ana = res.rows.find((r) => r.userId === "u1")!;
    expect(ana).toMatchObject({ estimatedMinutes: 60, loggedMinutes: 90, remainingMinutes: 0 });
  });
});

describe("over capacity is decided on minutes (BR-13a)", () => {
  // A Saturday at a five-day company: no working day is left this week.
  const SATURDAY = new Date("2026-08-08T09:00:00.000Z");

  beforeEach(() => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana")] as never);
  });

  it("flags 8h due today against a weekend's zero capacity, with no percentage", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      {
        id: "i1",
        assigneeId: "u1",
        estimateMinutes: 480,
        dueDate: new Date("2026-08-08T00:00:00.000Z"),
        sprint: null,
        project: ALPHA,
      },
    ] as never);
    const res = await WorkloadService.getWorkload(manager, {}, SATURDAY);
    expect(res.grid.weeks[0]!.capacityMinutes).toBe(0);
    const cell = res.grid.rows[0]!.weeks[0]!;
    expect(cell.minutes).toBe(480);
    expect(cell.percentOfCapacity).toBeNull();
    expect(cell.overCapacity).toBe(true);
  });

  it("flags a cell one minute over, though its percentage rounds to 100", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      {
        id: "i1",
        assigneeId: "u1",
        estimateMinutes: 2401,
        dueDate: new Date("2026-07-01T00:00:00.000Z"),
        sprint: null,
        project: ALPHA,
      },
    ] as never);
    const res = await WorkloadService.getWorkload(manager, {}, SATURDAY);
    const overdue = res.grid.rows[0]!.overdue;
    expect(overdue.percentOfCapacity).toBe(100);
    expect(overdue.overCapacity).toBe(true);
  });

  it("does not flag an empty cell", async () => {
    const res = await WorkloadService.getWorkload(manager, {}, SATURDAY);
    expect(res.grid.rows[0]!.weeks.every((c) => !c.overCapacity)).toBe(true);
  });
});

describe("Active sprints filter (BR-18)", () => {
  beforeEach(() => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana")] as never);
  });

  it("asks the repository for active-sprint work only, and echoes the filter", async () => {
    const res = await WorkloadService.getWorkload(manager, { sprint: "active" });
    expect(repo.openIssuesForUsers).toHaveBeenCalledWith(["u1"], "org-1", { activeSprintOnly: true });
    expect(res.sprint).toBe("active");
  });

  it("reads all open work without it", async () => {
    const res = await WorkloadService.getWorkload(manager);
    expect(repo.openIssuesForUsers).toHaveBeenCalledWith(["u1"], "org-1", { activeSprintOnly: false });
    expect(res.sprint).toBeNull();
  });

  it("names the one sprint the unestimated work sits in, and each project's sprint", async () => {
    const S1 = { id: "s1", startDate: null, endDate: null };
    const S2 = { id: "s2", startDate: null, endDate: null };
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: null, sprint: S1, project: ALPHA },
      { id: "i2", assigneeId: "u1", estimateMinutes: 60, sprint: S2, project: BETA },
    ] as never);
    const res = await WorkloadService.getWorkload(manager, { sprint: "active" });
    expect(res.unestimatedSprintId).toBe("s1");
    expect(res.projects.find((p) => p.projectId === "p1")!.sprintId).toBe("s1");
    expect(res.projects.find((p) => p.projectId === "p2")!.sprintId).toBe("s2");
  });

  it("names no sprint when the unestimated work spans several", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: null, sprint: { id: "s1" }, project: ALPHA },
      { id: "i2", assigneeId: "u1", estimateMinutes: null, sprint: { id: "s2" }, project: BETA },
    ] as never);
    const res = await WorkloadService.getWorkload(manager, { sprint: "active" });
    expect(res.unestimatedSprintId).toBeNull();
  });

  it("names no sprint at all without the filter", async () => {
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: null, sprint: { id: "s1" }, project: ALPHA },
    ] as never);
    const res = await WorkloadService.getWorkload(manager);
    expect(res.unestimatedSprintId).toBeNull();
    expect(res.projects[0]!.sprintId).toBeNull();
  });
});

describe("unassigned work (BR-19)", () => {
  beforeEach(() => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana")] as never);
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 600, project: ALPHA },
      { id: "i2", assigneeId: "u1", estimateMinutes: 60, project: BETA },
    ] as never);
  });

  it("counts it in the projects the team has open work in, most remaining first", async () => {
    repo.unassignedBySprint.mockResolvedValue([
      { sprintId: null, _count: { _all: 3 } },
      { sprintId: "s1", _count: { _all: 2 } },
    ] as never);
    const res = await WorkloadService.getWorkload(manager);
    expect(repo.unassignedBySprint).toHaveBeenCalledWith(["p1", "p2"], "org-1", false);
    expect(res.unassigned).toEqual({ openIssues: 5, projectIds: ["p1", "p2"], sprintId: null });
  });

  it("names the one sprint it sits in under the Active sprints filter", async () => {
    repo.unassignedBySprint.mockResolvedValue([{ sprintId: "s1", _count: { _all: 2 } }] as never);
    const res = await WorkloadService.getWorkload(manager, { sprint: "active" });
    expect(repo.unassignedBySprint).toHaveBeenCalledWith(["p1", "p2"], "org-1", true);
    expect(res.unassigned.sprintId).toBe("s1");
  });

  it("reads nothing when the team has no open work anywhere", async () => {
    repo.openIssuesForUsers.mockResolvedValue([] as never);
    const res = await WorkloadService.getWorkload(manager);
    expect(repo.unassignedBySprint).not.toHaveBeenCalled();
    expect(res.unassigned.openIssues).toBe(0);
  });
});

describe("a project lead's view (BR-17)", () => {
  const lead: Actor = { userId: "lead-1", orgRole: "MEMBER", organizationId: "org-1" };
  const led = (id: string, name: string, members = 2) =>
    ({ id, key: name.slice(0, 3).toUpperCase(), name, _count: { members } }) as never;

  beforeEach(() => {
    managesTeams();
    repo.ledProjects.mockResolvedValue([led("p1", "Alpha", 2), led("p2", "Beta", 5)] as never);
    repo.projectMembers.mockResolvedValue([user("u1", "Ana"), user("lead-1", "Lee")] as never);
    repo.openAssignedIssuesInProject.mockResolvedValue([] as never);
    repo.activeUsersByIds.mockResolvedValue([] as never);
  });

  it("lists the projects they lead, and opens on the largest when they manage no team", async () => {
    const res = await WorkloadService.getWorkload(lead);
    expect(res.teams).toEqual([]);
    expect(res.ledProjects.map((p) => [p.id, p.memberCount])).toEqual([
      ["p1", 2],
      ["p2", 5],
    ]);
    expect(res.selectedProjectId).toBe("p2");
    expect(res.selectedTeamId).toBeNull();
    expect(repo.openAssignedIssuesInProject).toHaveBeenCalledWith("p2", "org-1", false);
  });

  it("counts that project's work only, and includes a non-member still assigned there", async () => {
    repo.openAssignedIssuesInProject.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 600, project: ALPHA },
      { id: "i2", assigneeId: "gone", estimateMinutes: 60, project: ALPHA },
    ] as never);
    repo.activeUsersByIds.mockResolvedValue([
      { id: "gone", name: "Gus", email: "g@x.com", avatarUrl: null },
    ] as never);
    const res = await WorkloadService.getWorkload(lead, { projectId: "p1" });
    expect(repo.openIssuesForUsers).not.toHaveBeenCalled();
    expect(repo.activeUsersByIds).toHaveBeenCalledWith(["gone"], "org-1");
    expect(res.rows.map((r) => r.userId).sort()).toEqual(["gone", "lead-1", "u1"]);
    expect(res.totals.remainingMinutes).toBe(660);
    expect(repo.unassignedBySprint).toHaveBeenCalledWith(["p1"], "org-1", false);
  });

  it("404s a project they do not lead", async () => {
    await expect(WorkloadService.getWorkload(lead, { projectId: "p9" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("still opens on a team for someone who manages one and leads a project", async () => {
    vis.hierarchyRows.mockResolvedValue([
      { id: "t1", name: "Payments", parentTeamId: null, managerId: "lead-1" },
    ] as never);
    const res = await WorkloadService.getWorkload(lead);
    expect(res.selectedTeamId).toBe("t1");
    expect(res.ledProjects).toHaveLength(2);
  });

  it("drills into a person in the project, narrowed to it", async () => {
    repo.personInProject.mockResolvedValue(true);
    repo.openEstimatesForUser.mockResolvedValue([] as never);
    await WorkloadService.getUserIssues(lead, "u1", { projectId: "p1", sprint: "active" });
    expect(repo.personInProject).toHaveBeenCalledWith("u1", "p1", "org-1");
    expect(repo.openEstimatesForUser).toHaveBeenCalledWith("u1", "org-1", expect.any(Number), {
      projectId: "p1",
      activeSprintOnly: true,
    });
    // Granted by the project, not the people rule: not a management read.
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("404s a drill-in for someone outside the project", async () => {
    repo.personInProject.mockResolvedValue(false);
    await expect(
      WorkloadService.getUserIssues(lead, "stranger", { projectId: "p1" }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("404s a drill-in through a project they do not lead", async () => {
    await expect(
      WorkloadService.getUserIssues(lead, "u1", { projectId: "p9" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.personInProject).not.toHaveBeenCalled();
  });

  it("lets Home and the sidebar link a lead to the page", async () => {
    repo.leadsAnyProject.mockResolvedValue({ id: "pm-1" } as never);
    repo.openEstimatesForUser.mockResolvedValue([] as never);
    expect(await WorkloadService.hasScope(lead)).toBe(true);
    expect((await WorkloadService.getMyQueue(lead)).canViewTeam).toBe(true);
  });
});

// HOME-32 — Home's Team load asks for the rows and totals alone, on the same path.
describe("rows and totals only (HOME-32)", () => {
  const NOW = new Date("2026-08-06T09:00:00.000Z");
  beforeEach(() => {
    repo.teamMembers.mockResolvedValue([user("u1", "Ana"), user("u2", "Bo"), user("u3", "Cy")] as never);
    repo.openIssuesForUsers.mockResolvedValue([
      { id: "i1", assigneeId: "u1", estimateMinutes: 6000, storyPoints: 3, dueDate: new Date("2026-08-12T00:00:00Z"), sprint: null, project: ALPHA },
      { id: "i2", assigneeId: "u2", estimateMinutes: null, storyPoints: null, dueDate: null, sprint: null, project: BETA },
      { id: "i3", assigneeId: "u1", estimateMinutes: 300, storyPoints: 1, dueDate: null, sprint: null, project: BETA },
    ] as never);
    repo.loggedByIssue.mockResolvedValue([{ issueId: "i1", _sum: { minutes: 600 } }] as never);
    repo.unassignedBySprint.mockResolvedValue([{ sprintId: null, _count: { _all: 4 } }] as never);
  });

  it("returns the same team, rows and totals as the full answer, and skips the rest", async () => {
    const full = await WorkloadService.getWorkload(manager, {}, NOW);
    vi.mocked(repo.unassignedBySprint).mockClear();
    const rows = await WorkloadService.getWorkload(manager, {}, NOW, "rows");
    expect(rows.selectedTeamId).toBe(full.selectedTeamId);
    expect(rows.teams).toEqual(full.teams);
    expect(rows.rows).toEqual(full.rows);
    expect(rows.totals).toEqual(full.totals);
    expect(rows.workingWeek).toEqual(full.workingWeek);
    // The full answer had a grid, projects and unassigned work; rows-only reads none of it.
    expect(full.projects.length).toBeGreaterThan(0);
    expect(full.unassigned.openIssues).toBe(4);
    expect(rows.projects).toEqual([]);
    expect(rows.grid.rows).toEqual([]);
    expect(rows.unassigned.openIssues).toBe(0);
    expect(repo.unassignedBySprint).not.toHaveBeenCalled();
  });
});

// ── A grid cell's issues (BR-22) ────────────────────────────────────────────
// The list must be the cell: same issues, same allocation, same scope and
// audit as the drill-in.

describe("a grid cell's issues (BR-22)", () => {
  // A Thursday. Horizon: Aug 3–7, Aug 10–14, Aug 17–21, Aug 24–28.
  const NOW = new Date("2026-08-06T09:00:00.000Z");
  const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  const issue = (id: string, over: Record<string, unknown>) => ({
    id,
    key: `A-${id.slice(1)}`,
    title: `Issue ${id}`,
    status: "TODO",
    assigneeId: "u1",
    estimateMinutes: null,
    storyPoints: null,
    dueDate: null,
    sprint: null,
    project: ALPHA,
    ...over,
  });
  const ISSUES = [
    // Thu 6 → Fri 21 Aug: 200 / 500 / 500.
    issue("i1", { estimateMinutes: 1200, dueDate: utc("2026-08-21") }),
    // Thu 6 → Fri 14 Aug: 2 + 5 days of 700 → 200 / 500.
    issue("i2", { estimateMinutes: 700, dueDate: utc("2026-08-14") }),
    // Sprint 10 → 14 Aug, no due date: all in week 2, inferred.
    issue("i3", {
      estimateMinutes: 300,
      sprint: { id: "s1", startDate: utc("2026-08-10"), endDate: utc("2026-08-14") },
    }),
    // No minutes: unestimated, and overrun by its log.
    issue("i4", { dueDate: utc("2026-08-14") }),
    issue("i5", { estimateMinutes: 60, dueDate: utc("2026-08-14") }),
    // Undated.
    issue("i6", { estimateMinutes: 90 }),
  ];
  const TEAM = { week: "2026-08-10", teamId: "t1" } as const;

  beforeEach(() => {
    vis.memberIdsOfTeams.mockResolvedValue([{ userId: "u1" }] as never);
    repo.findTeam.mockResolvedValue({ id: "t1", organizationId: "org-1", name: "Payments" } as never);
    repo.teamMembers.mockResolvedValue([user("u1", "Ana")] as never);
    repo.activeUsersByIds.mockResolvedValue([{ id: "u1" }] as never);
    repo.openIssuesForCell.mockResolvedValue(ISSUES as never);
    repo.openIssuesForUsers.mockResolvedValue(ISSUES as never);
    repo.loggedByIssue.mockResolvedValue([{ issueId: "i5", _sum: { minutes: 90 } }] as never);
  });

  it("lists the issues the cell counts, with the cell's share each, summing to the grid's cell", async () => {
    const res = await WorkloadService.getCellIssues(manager, "u1", TEAM, NOW);
    expect(res.issues.map((i) => [i.key, i.minutes, i.inferred])).toEqual([
      ["A-1", 500, false],
      ["A-2", 500, false],
      ["A-3", 300, true],
    ]);
    expect(res).toMatchObject({ userId: "u1", week: "2026-08-10", label: "Aug 10–14", minutes: 1300, issueCount: 3 });

    const grid = (await WorkloadService.getWorkload(manager, { teamId: "t1" }, NOW)).grid;
    const row = grid.rows.find((r) => r.userId === "u1")!;
    expect(row.weeks[1]!.minutes).toBe(res.minutes);
  });

  it("reads every column the grid has, and nothing for the unestimated or overrun", async () => {
    const week1 = await WorkloadService.getCellIssues(manager, "u1", { ...TEAM, week: "2026-08-03" }, NOW);
    expect(week1.issues.map((i) => [i.key, i.minutes])).toEqual([
      ["A-1", 200],
      ["A-2", 200],
    ]);
    const unscheduled = await WorkloadService.getCellIssues(manager, "u1", { ...TEAM, week: "unscheduled" }, NOW);
    expect(unscheduled).toMatchObject({ label: "Unscheduled", minutes: 90, issueCount: 1 });
    const overdue = await WorkloadService.getCellIssues(manager, "u1", { ...TEAM, week: "overdue" }, NOW);
    expect(overdue).toMatchObject({ label: "Overdue", minutes: 0, issues: [] });
    for (const r of [week1, unscheduled, overdue]) {
      expect(r.issues.map((i) => i.key)).not.toContain("A-4");
      expect(r.issues.map((i) => i.key)).not.toContain("A-5");
    }
  });

  it("refuses a week no longer on the grid, before reading or auditing anything", async () => {
    await expect(
      WorkloadService.getCellIssues(manager, "u1", { ...TEAM, week: "2026-07-27" }, NOW),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(audit.record).not.toHaveBeenCalled();
    expect(repo.openIssuesForCell).not.toHaveBeenCalled();
  });

  it("audits a manager's read of a report's cell as the drill-in does (ADR-0096 §4)", async () => {
    await WorkloadService.getCellIssues(manager, "u1", TEAM, NOW);
    expect(audit.record).toHaveBeenCalledWith(manager, "u1", "WORKLOAD");
  });

  it("404s someone outside the caller's scope, and writes nothing", async () => {
    vis.memberIdsOfTeams.mockResolvedValue([{ userId: "someone-else" }] as never);
    await expect(WorkloadService.getCellIssues(manager, "u1", TEAM, NOW)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      WorkloadService.getCellIssues(member, "u1", { week: "2026-08-10" }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(audit.record).not.toHaveBeenCalled();
    expect(repo.openIssuesForCell).not.toHaveBeenCalled();
  });

  it("404s a team outside the caller's scope, or a person not on that team", async () => {
    repo.findTeam.mockResolvedValue({ id: "t9", organizationId: "org-1", name: "Other" } as never);
    await expect(
      WorkloadService.getCellIssues(manager, "u1", { ...TEAM, teamId: "t9" }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);

    repo.findTeam.mockResolvedValue({ id: "t1", organizationId: "org-1", name: "Payments" } as never);
    repo.teamMembers.mockResolvedValue([user("u2", "Bo")] as never);
    await expect(WorkloadService.getCellIssues(manager, "u1", TEAM, NOW)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("404s another organization's team even for an admin (F-1)", async () => {
    repo.findTeam.mockResolvedValue({ id: "t1", organizationId: "org-2", name: "Payments" } as never);
    await expect(WorkloadService.getCellIssues(admin, "u1", TEAM, NOW)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("404s a deactivated person, who is in no grid row", async () => {
    repo.activeUsersByIds.mockResolvedValue([] as never);
    await expect(
      WorkloadService.getCellIssues(manager, "u1", { week: "2026-08-10" }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("narrows a lead's project cell like the page, and does not audit it (BR-17)", async () => {
    const lead: Actor = { userId: "lead-1", orgRole: "MEMBER", organizationId: "org-1" };
    managesTeams();
    repo.ledProjects.mockResolvedValue([{ id: "p1", key: "ALP", name: "Alpha", _count: { members: 2 } }] as never);
    repo.personInProject.mockResolvedValue(true);
    await WorkloadService.getCellIssues(lead, "u1", { week: "2026-08-10", projectId: "p1", sprint: "active" }, NOW);
    expect(repo.openIssuesForCell).toHaveBeenCalledWith("u1", "org-1", { projectId: "p1", activeSprintOnly: true });
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("pages 50 at a time, keeping the cell's full minutes and count on every page (WL-13)", async () => {
    repo.openIssuesForCell.mockResolvedValue(
      Array.from({ length: 60 }, (_, n) => issue(`i${n + 1}`, { estimateMinutes: 10 + n })) as never,
    );
    repo.loggedByIssue.mockResolvedValue([] as never);
    const all = Array.from({ length: 60 }, (_, n) => 10 + n).reduce((a, b) => a + b, 0);
    const res = await WorkloadService.getCellIssues(manager, "u1", { ...TEAM, week: "unscheduled" }, NOW);
    expect(res.issueCount).toBe(60);
    expect(res.issues).toHaveLength(50);
    expect(res.minutes).toBe(all);
    // Most first: the largest share leads; the smallest ten are the next page.
    expect(res.issues[0]!.minutes).toBe(69);
    expect(res.issues.at(-1)!.minutes).toBe(20);
    expect(res.nextCursor).toEqual(expect.any(String));

    const next = await WorkloadService.getCellIssues(
      manager,
      "u1",
      { ...TEAM, week: "unscheduled", cursor: res.nextCursor! },
      NOW,
    );
    expect(next).toMatchObject({ issueCount: 60, minutes: all, nextCursor: null });
    expect(next.issues.map((i) => i.minutes)).toEqual([19, 18, 17, 16, 15, 14, 13, 12, 11, 10]);
  });

  it("refuses a cursor it didn't mint, before auditing or reading", async () => {
    await expect(
      WorkloadService.getCellIssues(manager, "u1", { ...TEAM, cursor: "nonsense" }, NOW),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(audit.record).not.toHaveBeenCalled();
    expect(repo.openIssuesForCell).not.toHaveBeenCalled();
  });

  it("lists a person's Total as every issue with its whole remaining, summing to the row (BR-23)", async () => {
    const res = await WorkloadService.getCellIssues(manager, "u1", { ...TEAM, week: "total" }, NOW);
    expect(res.issues.map((i) => [i.key, i.minutes])).toEqual([
      ["A-1", 1200],
      ["A-2", 700],
      ["A-3", 300],
      ["A-6", 90],
    ]);
    expect(res.label).toBe("Total");
    const grid = (await WorkloadService.getWorkload(manager, { teamId: "t1" }, NOW)).grid;
    expect(res.minutes).toBe(grid.rows.find((r) => r.userId === "u1")!.totalMinutes);
    // A person-level read: audited like the cell.
    expect(audit.record).toHaveBeenCalledWith(manager, "u1", "WORKLOAD");
  });
});

describe("a Total-row figure's issues (BR-23)", () => {
  // Same Thursday and horizon as the cells above.
  const NOW = new Date("2026-08-06T09:00:00.000Z");
  const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  const issue = (id: string, assignee: { id: string; name: string }, over: Record<string, unknown>) => ({
    id,
    key: `A-${id.slice(1)}`,
    title: `Issue ${id}`,
    status: "TODO",
    assigneeId: assignee.id,
    assignee,
    estimateMinutes: null,
    storyPoints: null,
    dueDate: null,
    sprint: null,
    project: ALPHA,
    ...over,
  });
  const ANA = { id: "u1", name: "Ana" };
  const BO = { id: "u2", name: "Bo" };
  const ISSUES = [
    issue("i1", ANA, { estimateMinutes: 1200, dueDate: utc("2026-08-21") }),
    issue("i2", BO, { estimateMinutes: 700, dueDate: utc("2026-08-14") }),
    issue("i3", BO, { estimateMinutes: 90 }),
  ];

  beforeEach(() => {
    repo.findTeam.mockResolvedValue({ id: "t1", organizationId: "org-1", name: "Payments" } as never);
    repo.teamMembers.mockResolvedValue([user("u1", "Ana"), user("u2", "Bo")] as never);
    repo.openColumnIssuesForUsers.mockResolvedValue(ISSUES as never);
    repo.openIssuesForUsers.mockResolvedValue(ISSUES as never);
  });

  it("lists one column across the team's people, each naming its assignee, summing to the Total row", async () => {
    const res = await WorkloadService.getColumnIssues(manager, { week: "2026-08-10", teamId: "t1" }, NOW);
    expect(res.issues.map((i) => [i.key, i.assigneeName, i.minutes])).toEqual([
      ["A-1", "Ana", 500],
      ["A-2", "Bo", 500],
    ]);
    expect(res).toMatchObject({ label: "Aug 10–14", minutes: 1000, issueCount: 2, nextCursor: null });
    expect(repo.openColumnIssuesForUsers).toHaveBeenCalledWith(["u1", "u2"], "org-1", { activeSprintOnly: false });

    const grid = (await WorkloadService.getWorkload(manager, { teamId: "t1" }, NOW)).grid;
    expect(res.minutes).toBe(grid.rows.reduce((sum, r) => sum + r.weeks[1]!.minutes, 0));
    const everyone = await WorkloadService.getColumnIssues(manager, { week: "total", teamId: "t1" }, NOW);
    expect(everyone.minutes).toBe(grid.rows.reduce((sum, r) => sum + r.totalMinutes, 0));
  });

  it("is a roll-up: it writes no MANAGEMENT_VIEW (ADR-0096 §4)", async () => {
    await WorkloadService.getColumnIssues(manager, { week: "total", teamId: "t1" }, NOW);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("404s a team outside the caller's scope or organization, and a member's own team", async () => {
    repo.findTeam.mockResolvedValue({ id: "t9", organizationId: "org-1", name: "Other" } as never);
    await expect(
      WorkloadService.getColumnIssues(manager, { week: "total", teamId: "t9" }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
    repo.findTeam.mockResolvedValue({ id: "t1", organizationId: "org-2", name: "Payments" } as never);
    await expect(
      WorkloadService.getColumnIssues(admin, { week: "total", teamId: "t1" }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
    repo.findTeam.mockResolvedValue({ id: "t1", organizationId: "org-1", name: "Payments" } as never);
    managesTeams();
    await expect(
      WorkloadService.getColumnIssues(member, { week: "total", teamId: "t1" }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.openColumnIssuesForUsers).not.toHaveBeenCalled();
  });

  it("reads a lead's project like its grid, and 404s a project they don't lead (BR-17)", async () => {
    const lead: Actor = { userId: "lead-1", orgRole: "MEMBER", organizationId: "org-1" };
    managesTeams();
    repo.ledProjects.mockResolvedValue([{ id: "p1", key: "ALP", name: "Alpha", _count: { members: 2 } }] as never);
    repo.openColumnIssuesInProject.mockResolvedValue(ISSUES as never);
    const res = await WorkloadService.getColumnIssues(lead, { week: "unscheduled", projectId: "p1", sprint: "active" }, NOW);
    expect(repo.openColumnIssuesInProject).toHaveBeenCalledWith("p1", "org-1", true);
    expect(res.issues.map((i) => [i.key, i.assigneeId, i.minutes])).toEqual([["A-3", "u2", 90]]);
    await expect(
      WorkloadService.getColumnIssues(lead, { week: "total", projectId: "p2" }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("refuses to answer for no scope at all, and a week off the grid", async () => {
    await expect(WorkloadService.getColumnIssues(admin, { week: "total" }, NOW)).rejects.toBeInstanceOf(ValidationError);
    await expect(
      WorkloadService.getColumnIssues(manager, { week: "2026-07-27", teamId: "t1" }, NOW),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(repo.openColumnIssuesForUsers).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";
import { TEAM_LOAD_NAMES, toTeamLoad } from "@/features/home/lib/team-load";
import type { WorkloadDto, WorkloadRowDto, WorkloadStatus } from "@/features/workload/types/workload.types";

function row(name: string, status: WorkloadStatus, remainingMinutes: number, openIssues = 1): WorkloadRowDto {
  return {
    userId: `id-${name}`,
    name,
    email: `${name}@x.com`,
    avatarUrl: null,
    openIssues: status === "IDLE" ? 0 : openIssues,
    unestimated: 0,
    points: 0,
    estimatedMinutes: remainingMinutes,
    loggedMinutes: 0,
    remainingMinutes,
    weeksOfWork: Math.round((remainingMinutes / 2400) * 10) / 10,
    status,
  };
}

function workload(rows: WorkloadRowDto[], over: Partial<WorkloadDto> = {}): WorkloadDto {
  return {
    teams: [
      { id: "small", name: "Small", memberCount: 1 },
      { id: "t1", name: "Squad", memberCount: rows.length },
    ],
    ledProjects: [],
    selectedTeamId: "t1",
    selectedProjectId: null,
    sprint: null,
    unestimatedSprintId: null,
    unassigned: { openIssues: 0, projectIds: [], sprintId: null },
    rows,
    grid: { weeks: [], rows: [], hasOverdue: false, hasLater: false, hasInferred: false, weeklyCapacityMinutes: 2400 },
    projects: [],
    totals: {
      people: rows.length,
      openIssues: rows.reduce((n, r) => n + r.openIssues, 0),
      unestimated: 3,
      points: 0,
      remainingMinutes: rows.reduce((n, r) => n + r.remainingMinutes, 0),
      overloaded: rows.filter((r) => r.status === "OVERLOADED").length,
      idle: rows.filter((r) => r.status === "IDLE").length,
    },
    workingWeek: { minutesPerDay: 480, daysPerWeek: 5, weeklyMinutes: 2400, label: "8h × 5 days = 40h week" },
    ...over,
  };
}

describe("toTeamLoad (02_home BR-28)", () => {
  // Already in the service's order: most remaining first (21_workload BR-10).
  const rows = [
    row("Oz", "OVERLOADED", 6000),
    row("Ola", "OVERLOADED", 5000),
    row("Bea", "BALANCED", 3000),
    row("Lee", "LIGHT", 600),
    row("Lia", "LIGHT", 300),
    row("Ivy", "IDLE", 0),
  ];

  it("counts each band from the page's rows and keeps the page's order", () => {
    const load = toTeamLoad(workload(rows));
    expect(load.team).toEqual({ id: "t1", name: "Squad", memberCount: 6 });
    expect(load.teamCount).toBe(2);
    expect(load.people).toBe(6);
    expect(load.overloaded).toEqual({
      count: 2,
      people: [
        { userId: "id-Oz", name: "Oz", status: "OVERLOADED", weeksOfWork: 2.5, openIssues: 1 },
        { userId: "id-Ola", name: "Ola", status: "OVERLOADED", weeksOfWork: 2.1, openIssues: 1 },
      ],
    });
    expect(load.balanced.people.map((p) => p.name)).toEqual(["Bea"]);
    expect(load.openIssues).toBe(5);
    expect(load.unestimated).toBe(3);
    expect(load.workingWeek).toBe("8h × 5 days = 40h week");
  });

  it("names idle people first under Has room, then the least loaded (21_workload BR-21)", () => {
    const load = toTeamLoad(workload(rows));
    expect(load.hasRoom.count).toBe(3);
    expect(load.hasRoom.people.map((p) => p.name)).toEqual(["Ivy", "Lia", "Lee"]);
    expect(load.idle).toBe(1);
  });

  it("names at most five per band and still counts them all", () => {
    const many = Array.from({ length: 8 }, (_, i) => row(`P${i}`, "OVERLOADED", 9000 - i));
    const load = toTeamLoad(workload(many));
    expect(load.overloaded.count).toBe(8);
    expect(load.overloaded.people).toHaveLength(TEAM_LOAD_NAMES);
    expect(load.overloaded.people[0]!.name).toBe("P0");
  });

  it("has no team when Workload selected none, even if it fell back to a led project", () => {
    const load = toTeamLoad(
      workload(rows, { teams: [], selectedTeamId: null, selectedProjectId: "p1" }),
    );
    expect(load).toMatchObject({ team: null, teamCount: 0, people: 0, idle: 0, unestimated: 0 });
    expect(load.overloaded).toEqual({ count: 0, people: [] });
    expect(load.hasRoom).toEqual({ count: 0, people: [] });
  });
});

import type { Actor } from "@/shared/types/actor";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { treeRows } from "@/features/teams/lib/team-tree";
import { DeliveryRepository } from "@/features/reports/repositories/delivery.repository";
import {
  averageThroughput,
  cycleTimeOf,
  deliveryWeeks,
  emptyCounts,
  rollup,
  teamKeyId,
  teamKeyOf,
  totalOf,
  weeklyDelivery,
  weeksWindow,
  type RollupCell,
} from "@/features/reports/lib/delivery";
import { orgClock } from "@/shared/lib/org-day.server";
import type { DeliveryQuery } from "@/features/reports/validation/delivery.schemas";
import type {
  DeliveryDto,
  DeliveryProjectDto,
  DeliveryTeamDto,
  DeliveryTeamRowDto,
} from "@/features/reports/types/delivery.types";

// The Delivery page (11_reports BR-10, ADR-0092).
//
// RBAC: every member of the organization sees every ACTIVE project here
// (Arin, 2026-12-27), the same reach 03_projects BR-7 gives each project's own
// Reports tab. Not ADR-0040's membership scope: this page answers "how is the
// organization delivering", which a membership slice cannot. Tenant scope
// (F-1) always applies.
export const DeliveryService = {
  /**
   * The filters' choices without the figures: every active project and every
   * live team. A dashboard's delivery card picks and checks its options from
   * these (25_dashboards BR-15, ADR-0097), so it offers what this page offers.
   */
  async choices(actor: Actor): Promise<{ projects: DeliveryProjectDto[]; teams: DeliveryTeamDto[] }> {
    const [projects, teams] = await Promise.all([
      DeliveryRepository.activeProjects(actor.organizationId),
      DeliveryRepository.teams(actor.organizationId),
    ]);
    return { projects, teams };
  },

  async get(actor: Actor, query: DeliveryQuery, now: Date = new Date()): Promise<DeliveryDto> {
    const organizationId = actor.organizationId;
    const [projects, teams, clock] = await Promise.all([
      DeliveryRepository.activeProjects(organizationId),
      DeliveryRepository.teams(organizationId),
      orgClock(organizationId, now),
    ]);
    // Filters are lenses, not lookups: an id that isn't an active project or
    // a live team of this organization is dropped, and `filters` says so.
    const projectId = projects.some((p) => p.id === query.projectId) ? query.projectId! : null;
    const teamId = teams.some((t) => t.id === query.teamId) ? query.teamId! : null;

    // Weeks are the organization's Monday–Sunday (ADR-0095), like the
    // completedFrom/To list each bar opens.
    const weeks = deliveryWeeks(clock.today, query.weeks);
    const window = weeksWindow(weeks, clock.timeZone)!;
    const scope = { kind: "organization" as const, organizationId, projectId, teamId };
    const [finished, open, listed] = await Promise.all([
      DeliveryRepository.finishedIssues(scope, window.from, window.to),
      DeliveryRepository.openCells(scope),
      projectId ? Promise.resolve(null) : SavedViewService.projectScope(actor),
    ]);

    const weekly = weeklyDelivery(finished, weeks, clock.timeZone);
    const cells: RollupCell[] = [
      ...open.map((c) => ({
        projectId: c.projectId,
        team: teamKeyOf(c.assigned, c.teamId),
        status: c.status,
        count: c.count,
      })),
      // Done = finished in the range: the window `finished` was read over.
      ...finished.map((f) => ({
        projectId: f.projectId,
        team: teamKeyOf(f.assigned, f.teamId),
        status: "DONE" as const,
        count: 1,
      })),
    ];

    const byProjectId = rollup(cells, (c) => c.projectId);
    const byProject = projects
      .filter((p) => byProjectId.has(p.id))
      .map((p) => ({ ...p, ...byProjectId.get(p.id)! }))
      // Most open work first: the projects an exec is asking about.
      .sort((a, b) => b.open - a.open || b.done - a.done || a.name.localeCompare(b.name));

    const byTeamKey = rollup(cells, (c) => teamKeyId(c.team));
    // Every team, in its tree, even with nothing open: an idle team is an
    // answer too. Counts are each team's direct members.
    const shownTeams = teamId ? teams.filter((t) => t.id === teamId) : teams;
    const byTeam: DeliveryTeamRowDto[] = treeRows(shownTeams, new Set()).map(({ team, depth }) => ({
      id: team.id,
      kind: "TEAM",
      name: team.name,
      depth,
      ...(byTeamKey.get(team.id) ?? emptyCounts()),
    }));
    for (const kind of ["NO_TEAM", "UNASSIGNED"] as const) {
      const counts = byTeamKey.get(kind);
      if (counts) byTeam.push({ id: null, kind, name: kind === "NO_TEAM" ? "No team" : "Unassigned", depth: 0, ...counts });
    }

    const counted = projectId ? 1 : projects.length;
    const visible = listed ? new Set(listed) : null;
    return {
      generatedAt: now.toISOString(),
      range: { weeks: query.weeks, from: weeks[0]!.start, to: weeks.at(-1)!.end },
      filters: { projectId, teamId },
      projects,
      teams,
      weeks: weekly,
      throughput: {
        total: weekly.reduce((sum, w) => sum + w.completed, 0),
        averagePerWeek: averageThroughput(weekly),
      },
      cycleTime: cycleTimeOf(finished),
      byProject,
      byTeam,
      totals: totalOf(byProjectId.values()),
      listScope: {
        counted,
        listed: visible ? projects.filter((p) => visible.has(p.id)).length : counted,
      },
    };
  },
};

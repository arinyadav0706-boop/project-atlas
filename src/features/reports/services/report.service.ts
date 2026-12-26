import { ProjectService } from "@/features/projects/services/project.service";
import { NotFoundError } from "@/shared/lib/errors";
import { orgClock, orgToday } from "@/shared/lib/org-day.server";
import type { Actor } from "@/shared/types/actor";
import type { ReportMetaDto, ReportResultDto, SprintReplay } from "@/features/reports/types/report.types";
import { REPORTS, REPORTS_BY_ID, reportMeta } from "@/features/reports/services/report.registry";
import { ReportRepository } from "@/features/reports/repositories/report.repository";
import { buildBurndown, doneAt, drawnPoints } from "@/features/reports/lib/burndown";
import { statusCategoryOf } from "@/features/workflow/lib/status-history";

// Reports are read-only (ADR-0020). RBAC follows project visibility: any org
// member may view (VIEWER included); tenant scope (F-1) still applies.
async function requireProject(actor: Actor, projectId: string): Promise<void> {
  const context = await ProjectService.getContext(projectId);
  if (!context || context.organizationId !== actor.organizationId) {
    throw new NotFoundError("Project not found.");
  }
}

export const ReportService = {
  async listReports(actor: Actor, projectId: string): Promise<ReportMetaDto[]> {
    await requireProject(actor, projectId);
    return REPORTS.map(reportMeta);
  },

  async runReport(
    actor: Actor,
    projectId: string,
    reportId: string,
    params: Record<string, string> = {},
  ): Promise<ReportResultDto> {
    await requireProject(actor, projectId);
    const definition = REPORTS_BY_ID[reportId];
    if (!definition) throw new NotFoundError("Report not found.");
    return definition.compute(projectId, params, await orgClock(actor.organizationId));
  },

  /**
   * A sprint replayed exactly as the burndown replays it (12_Metrics §6), for
   * Home's burn-up and its breakdowns (02_home BR-19, BR-23). Null for a
   * sprint outside the caller's org or without both dates.
   */
  async sprintReplay(actor: Actor, sprintId: string, now?: Date): Promise<SprintReplay | null> {
    const sprint = await ReportRepository.sprintForReplay(sprintId);
    if (!sprint || sprint.project.organizationId !== actor.organizationId) return null;
    if (!sprint.startDate || !sprint.endDate) return null;
    const cohort = await ReportRepository.sprintCohort(sprint.id);
    const history = await ReportRepository.statusHistory(cohort.map((i) => i.id));
    const transitions = history.map((h) => ({
      issueId: h.entityId,
      from: statusCategoryOf(h.beforeData),
      to: statusCategoryOf(h.afterData),
      at: h.createdAt,
    }));
    // Reports' own fallback: points, unless nothing carries any (NO_SIZE).
    const unit = cohort.some((i) => i.storyPoints !== null) || cohort.length === 0 ? "points" : "issues";
    const dates = { startDate: sprint.startDate, endDate: sprint.endDate, active: sprint.status === "ACTIVE" };
    // Cut at the organization's today (ADR-0095); days are still sampled at
    // their UTC end — TZ-3.
    const series = buildBurndown(cohort, transitions, dates, unit, now ?? (await orgToday(actor.organizationId)));
    const drawn = drawnPoints(series.points);
    const lastDay = drawn.at(-1)?.day;
    const done = lastDay ? doneAt(cohort, transitions, lastDay) : new Set<string>();
    return {
      sprint: {
        id: sprint.id,
        name: sprint.name,
        projectId: sprint.projectId,
        startDate: sprint.startDate.toISOString().slice(0, 10),
        endDate: sprint.endDate.toISOString().slice(0, 10),
      },
      unit,
      scope: series.scope,
      // Home's burn-up is one point per day; the burndown's start point is not a day.
      points: series.points.filter((p) => !p.start).map((p) => ({
        day: p.day,
        completed: p.remaining === null ? null : series.scope - p.remaining,
      })),
      unsized: series.unsized,
      untrackedDone: series.untrackedDone,
      issues: cohort.map((i) => ({
        id: i.id,
        type: i.type,
        assigneeId: i.assigneeId,
        size: unit === "points" ? (i.storyPoints ?? 0) : 1,
        done: done.has(i.id),
      })),
    };
  },

  /** The completed sprint before this one in its project, if any (the burn-up's comparison). */
  async previousSprintId(actor: Actor, sprintId: string): Promise<string | null> {
    const sprint = await ReportRepository.sprintForReplay(sprintId);
    if (!sprint || sprint.project.organizationId !== actor.organizationId || !sprint.startDate) return null;
    return (await ReportRepository.previousCompletedSprint(sprint.projectId, sprint.startDate))?.id ?? null;
  },
};

import { ProjectService } from "@/features/projects/services/project.service";
import { NotFoundError } from "@/shared/lib/errors";
import { orgClock } from "@/shared/lib/org-day.server";
import type { Actor } from "@/shared/types/actor";
import type { ReportMetaDto, ReportResultDto, SprintReplay } from "@/features/reports/types/report.types";
import type { IssueTypeDto } from "@/features/issues/types/issue.types";
import {
  REPORTS,
  REPORTS_BY_ID,
  buildSprintSeries,
  loadSprintHistory,
  reportMeta,
} from "@/features/reports/services/report.registry";
import { ReportRepository } from "@/features/reports/repositories/report.repository";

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
   * Home's burn-up and its breakdowns (02_home BR-19, BR-23): the same load and
   * the same engine (RP-10), so a sprint with scope tracking (ADR-0091) shows
   * the same scope and completed on each day here as on Reports. Null for a
   * sprint outside the caller's org or without both dates.
   */
  async sprintReplay(actor: Actor, sprintId: string, now?: Date): Promise<SprintReplay | null> {
    const sprint = await ReportRepository.sprintForReplay(sprintId);
    if (!sprint || sprint.project.organizationId !== actor.organizationId) return null;
    if (!sprint.startDate || !sprint.endDate) return null;
    const [history, clock] = await Promise.all([
      loadSprintHistory(sprint.projectId, sprint.id),
      orgClock(actor.organizationId),
    ]);
    // Reports' own fallback: points, unless nothing carries any (NO_SIZE). A
    // tracked sprint's committed sizes are the frozen ones.
    const sized = [...history.issues, ...(history.kind === "v2" ? history.record.rows : [])];
    const unit = sized.some((i) => i.storyPoints !== null) || sized.length === 0 ? "points" : "issues";
    const { series } = buildSprintSeries(
      history,
      { ...sprint, startDate: sprint.startDate, endDate: sprint.endDate },
      unit,
      { today: now ?? clock.today, timeZone: clock.timeZone },
    );
    // Home's burn-up is one point per day; the burndown's start point is not a day.
    const points = series.points.filter((p) => !p.start).map((p) => {
      const scope = p.remaining === null ? null : (p.scope ?? series.scope);
      return { day: p.day, scope, completed: scope === null || p.remaining === null ? null : scope - p.remaining };
    });
    const issueById = new Map<string, { type: IssueTypeDto; assigneeId: string | null }>(
      history.issues.map((i) => [i.id, i]),
    );
    return {
      sprint: {
        id: sprint.id,
        name: sprint.name,
        projectId: sprint.projectId,
        startDate: sprint.startDate.toISOString().slice(0, 10),
        endDate: sprint.endDate.toISOString().slice(0, 10),
      },
      unit,
      committed: series.scope,
      scope: points.filter((p) => p.scope !== null).at(-1)?.scope ?? series.scope,
      points,
      unsized: series.unsized,
      untrackedDone: series.untrackedDone,
      issues: series.members.flatMap((m) => {
        const issue = issueById.get(m.id);
        return issue ? [{ id: m.id, type: issue.type, assigneeId: issue.assigneeId, size: m.size, done: m.done }] : [];
      }),
    };
  },

  /** The completed sprint before this one in its project, if any (the burn-up's comparison). */
  async previousSprintId(actor: Actor, sprintId: string): Promise<string | null> {
    const sprint = await ReportRepository.sprintForReplay(sprintId);
    if (!sprint || sprint.project.organizationId !== actor.organizationId || !sprint.startDate) return null;
    return (await ReportRepository.previousCompletedSprint(sprint.projectId, sprint.startDate))?.id ?? null;
  },
};

import { z } from "zod";
import { elevate, canManageProject } from "@/features/authorization/permission";
import {
  ProjectDirectoryRepository,
  type ProjectPersonRow,
  type ProjectPosition,
} from "@/features/projects/repositories/project-directory.repository";
import type {
  ProjectDirectoryItemDto,
  ProjectDirectoryPageDto,
  ProjectDirectoryPersonDto,
} from "@/features/projects/types/project-directory.types";
import type { ProjectDirectoryQuery } from "@/features/projects/validation/project.schemas";
import { ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";

// The Projects page (03_projects.md BR-9). Everyone in the organization can see
// every project (BR-7), so the only scope is the organization.

const PEOPLE_SHOWN = 4;

const STATUS_FIELD = {
  TODO: "todo",
  IN_PROGRESS: "inProgress",
  IN_REVIEW: "inReview",
  DONE: "done",
} as const;

// The cursor holds the last row's place in the order instead of its id, so the
// next page is still right if that project was starred or opened in between.
function encodeCursor({ starred, openedAt, createdAt, id }: ProjectPosition): string {
  return Buffer.from(
    JSON.stringify([starred, openedAt.getTime(), createdAt.getTime(), id]),
  ).toString("base64url");
}

const instant = z.number().int().min(0).max(Date.UTC(2200, 0));
const cursorSchema = z.tuple([z.boolean(), instant, instant, z.string().min(1)]);

function decodeCursor(cursor: string): ProjectPosition {
  try {
    const [starred, openedAt, createdAt, id] = cursorSchema.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString()),
    );
    return { starred, openedAt: new Date(openedAt), createdAt: new Date(createdAt), id };
  } catch {
    throw new ValidationError("That page link is not valid. Start again from the first page.");
  }
}

/** Whole percent, and never 100 while something is still open. */
export function percentDone(done: number, total: number): number {
  if (total === 0) return 0;
  return done === total ? 100 : Math.min(99, Math.round((done / total) * 100));
}

const toPerson = (row: ProjectPersonRow): ProjectDirectoryPersonDto => ({
  userId: row.userId,
  name: row.name,
  avatarUrl: row.avatarUrl,
});

export const ProjectDirectoryService = {
  async list(actor: Actor, query: ProjectDirectoryQuery): Promise<ProjectDirectoryPageDto> {
    const filter = {
      organizationId: actor.organizationId,
      userId: actor.userId,
      status: query.status,
      q: query.q,
      starredOnly: query.starred,
    };
    const after = query.cursor ? decodeCursor(query.cursor) : null;
    const [rows, { total, otherStatusTotal, ...counts }] = await Promise.all([
      ProjectDirectoryRepository.page(filter, { after, take: query.take }),
      ProjectDirectoryRepository.counts(filter),
    ]);
    const shown = rows.slice(0, query.take);
    const ids = shown.map((row) => row.id);

    const [people, memberships, issueCounts, sprints] = await Promise.all([
      ProjectDirectoryRepository.people(ids, PEOPLE_SHOWN),
      ProjectDirectoryRepository.myMemberships(ids, actor.userId),
      ProjectDirectoryRepository.issuesByStatus(ids),
      ProjectDirectoryRepository.activeSprints(ids),
    ]);
    const sprintCounts = await ProjectDirectoryRepository.sprintIssuesByStatus(
      sprints.map((sprint) => sprint.id),
    );

    const items = shown.map((row): ProjectDirectoryItemDto => {
      const team = people.filter((person) => person.projectId === row.id);
      const lead = team.find((person) => person.isLead);
      const memberRole = memberships.find((m) => m.projectId === row.id)?.role ?? null;

      const issues = { todo: 0, inProgress: 0, inReview: 0, done: 0 };
      for (const count of issueCounts) {
        if (count.projectId === row.id) issues[STATUS_FIELD[count.status]] = count._count._all;
      }

      const sprint = sprints.find((s) => s.projectId === row.id);
      const inSprint = sprintCounts.filter((count) => count.sprintId === sprint?.id);
      const totalIssues = inSprint.reduce((sum, count) => sum + count._count._all, 0);
      const doneIssues = inSprint.find((count) => count.status === "DONE")?._count._all ?? 0;

      return {
        id: row.id,
        key: row.key,
        name: row.name,
        description: row.description,
        status: row.status,
        starred: row.starred,
        memberRole,
        canManage: canManageProject(elevate(actor, memberRole)),
        lead: lead ? toPerson(lead) : null,
        leadCount: team[0]?.leadCount ?? 0,
        members: team.map(toPerson),
        memberCount: team[0]?.memberCount ?? 0,
        issues,
        activeSprint: sprint
          ? {
              id: sprint.id,
              name: sprint.name,
              totalIssues,
              doneIssues,
              percentDone: percentDone(doneIssues, totalIssues),
            }
          : null,
      };
    });

    return {
      items,
      nextCursor: rows.length > query.take ? encodeCursor(shown[shown.length - 1]!) : null,
      total,
      otherStatusTotal,
      counts,
    };
  },
};

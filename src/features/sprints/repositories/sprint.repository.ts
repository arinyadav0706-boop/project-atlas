import { prisma } from "@/shared/lib/db";
import { NotFoundError } from "@/shared/lib/errors";
import type { Prisma } from "@prisma/client";
// One card shape for every list surface — see issue-card.repository.ts.
import { issueCardSelect } from "@/features/issues/repositories/issue-card.repository";
// The backlog's definition of a planning list, with this sprint's id.
import { planningWhere } from "@/features/backlog/repositories/backlog.repository";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §4).
// Sprint lifecycle + the derived progress read live here; issue membership
// writes stay in issue.repository (one owner per table's mutations).

const sprintSelect = {
  id: true,
  projectId: true,
  name: true,
  goal: true,
  status: true,
  startDate: true,
  endDate: true,
} as const;

// At completion (ADR-0091): what became of each issue in the sprint's scope.
// Issues still here are Done or carried over; issues added mid-sprint get their
// row now, sized as they stand; committed issues no longer here were removed.
// Skipped for a sprint that started before scope was recorded (v1).
async function recordOutcomes(tx: Prisma.TransactionClient, sprintId: string, actorId: string) {
  const sprint = await tx.sprint.findUnique({ where: { id: sprintId }, select: { scopeSnapshotAt: true } });
  if (!sprint?.scopeSnapshotAt) return;
  const [members, rows] = await Promise.all([
    tx.issue.findMany({
      where: { sprintId, deletedAt: null, type: { not: "SUBTASK" } },
      select: { id: true, status: true, storyPoints: true, estimateMinutes: true },
    }),
    tx.sprintScopeIssue.findMany({ where: { sprintId, deletedAt: null }, select: { issueId: true } }),
  ]);
  const known = new Set(rows.map((r) => r.issueId));
  const outcomeOf = (status: string) => (status === "DONE" ? ("DONE" as const) : ("CARRIED_OVER" as const));
  await tx.sprintScopeIssue.createMany({
    data: members
      .filter((m) => !known.has(m.id))
      .map((m) => ({
        sprintId,
        issueId: m.id,
        committed: false,
        storyPoints: m.storyPoints,
        estimateMinutes: m.estimateMinutes,
        outcome: outcomeOf(m.status),
        createdBy: actorId,
      })),
    skipDuplicates: true,
  });
  for (const outcome of ["DONE", "CARRIED_OVER"] as const) {
    const ids = members.filter((m) => known.has(m.id) && outcomeOf(m.status) === outcome).map((m) => m.id);
    if (ids.length > 0) {
      await tx.sprintScopeIssue.updateMany({
        where: { sprintId, issueId: { in: ids } },
        data: { outcome, updatedBy: actorId },
      });
    }
  }
  await tx.sprintScopeIssue.updateMany({
    where: { sprintId, outcome: null, issueId: { notIn: members.map((m) => m.id) } },
    data: { outcome: "REMOVED", updatedBy: actorId },
  });
}

export const SprintRepository = {
  async create(input: { projectId: string; name: string; goal: string | null; actorId: string }) {
    // Append to the end of the queue (FUT-8): one past the current max position.
    const last = await prisma.sprint.findFirst({
      where: { projectId: input.projectId, deletedAt: null },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    return prisma.sprint.create({
      data: {
        projectId: input.projectId,
        name: input.name,
        goal: input.goal,
        position: (last?.position ?? -1) + 1,
        createdBy: input.actorId,
      },
      select: sprintSelect,
    });
  },

  listByProject(projectId: string) {
    return prisma.sprint.findMany({
      where: { projectId, deletedAt: null },
      select: sprintSelect,
      // ACTIVE first, then PLANNED, then COMPLETED — newest within each.
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    });
  },

  findById(id: string) {
    return prisma.sprint.findFirst({
      where: { id, deletedAt: null },
      select: sprintSelect,
    });
  },

  // Non-completed sprints for the planning view (ADR-0015): the ACTIVE one and
  // all PLANNED ones. Enum order is PLANNED < ACTIVE, so `status desc` puts
  // ACTIVE first; within a status, oldest-created first (the planning queue).
  listPlanning(projectId: string) {
    return prisma.sprint.findMany({
      where: { projectId, status: { in: ["PLANNED", "ACTIVE"] }, deletedAt: null },
      select: sprintSelect,
      // ACTIVE first (status desc: PLANNED<ACTIVE), then the queue's `position`.
      orderBy: [{ status: "desc" }, { position: "asc" }, { createdAt: "asc" }],
    });
  },

  // Reindex the planned-sprint queue (FUT-8): assign position by the given order,
  // in one transaction. `orderedIds` are the caller's desired order; only sprints
  // present here are touched.
  reorderQueue(orderedIds: string[], actorId: string) {
    return prisma.$transaction(
      orderedIds.map((id, index) =>
        prisma.sprint.update({
          where: { id },
          data: { position: index, updatedBy: actorId },
        }),
      ),
    );
  },

  // Completed sprints for the past-sprints section, most-recently-ended first.
  listCompleted(projectId: string) {
    return prisma.sprint.findMany({
      where: { projectId, status: "COMPLETED", deletedAt: null },
      select: sprintSelect,
      orderBy: [{ endDate: "desc" }, { updatedAt: "desc" }],
    });
  },

  // The project's "current" sprint for the Backlog page: the ACTIVE one, else
  // the earliest-created PLANNED one. Null if the project has neither.
  async findCurrent(projectId: string) {
    const active = await prisma.sprint.findFirst({
      where: { projectId, status: "ACTIVE", deletedAt: null },
      select: sprintSelect,
    });
    if (active) return active;
    return prisma.sprint.findFirst({
      where: { projectId, status: "PLANNED", deletedAt: null },
      select: sprintSelect,
      orderBy: { createdAt: "asc" },
    });
  },

  update(id: string, data: Prisma.SprintUncheckedUpdateInput, actorId: string) {
    return prisma.sprint.update({
      where: { id },
      data: { ...data, updatedBy: actorId },
      select: sprintSelect,
    });
  },

  // Start (PLANNED → ACTIVE) with the one-ACTIVE-per-project rule (BR-1) enforced
  // transactionally: the count and the state change share a transaction so two
  // concurrent starts can't both win. Throws ConflictError-worthy signals to the
  // service via the returned discriminator.
  async start(id: string, projectId: string, actorId: string) {
    return prisma.$transaction(async (tx) => {
      const activeCount = await tx.sprint.count({
        where: { projectId, status: "ACTIVE", deletedAt: null, id: { not: id } },
      });
      if (activeCount > 0) return { ok: false as const, reason: "ANOTHER_ACTIVE" as const };
      // The committed scope (ADR-0091): what the team took on, frozen with its
      // sizes, in the same transaction as the start so the two cannot differ.
      const committed = await tx.issue.findMany({
        where: { sprintId: id, deletedAt: null, type: { not: "SUBTASK" } },
        select: { id: true, storyPoints: true, estimateMinutes: true },
      });
      await tx.sprintScopeIssue.createMany({
        data: committed.map((issue) => ({
          sprintId: id,
          issueId: issue.id,
          committed: true,
          storyPoints: issue.storyPoints,
          estimateMinutes: issue.estimateMinutes,
          createdBy: actorId,
        })),
        skipDuplicates: true,
      });
      const sprint = await tx.sprint.update({
        where: { id },
        data: { status: "ACTIVE", scopeSnapshotAt: new Date(), scopeSnapshotLate: false, updatedBy: actorId },
        select: sprintSelect,
      });
      return { ok: true as const, sprint };
    });
  },

  // Complete (ACTIVE → COMPLETED): flip the sprint and move every non-DONE issue
  // to `targetSprintId` (a follow-up PLANNED sprint) or, when null, back to the
  // backlog — keeping its rank — in one transaction (BR-3). Ranks are untouched,
  // so issues reappear in order.
  async complete(id: string, projectId: string, actorId: string, targetSprintId: string | null) {
    return prisma.$transaction(async (tx) => {
      const where = { sprintId: id, status: { not: "DONE" as const }, deletedAt: null };
      // Read before the write: afterwards nothing says who used to be here.
      const moved = await tx.issue.findMany({
        where: { ...where, type: { not: "SUBTASK" } },
        select: { id: true },
      });
      await recordOutcomes(tx, id, actorId);
      await tx.issue.updateMany({
        where,
        data: { sprintId: targetSprintId, updatedBy: actorId },
      });
      const sprint = await tx.sprint.update({
        where: { id },
        data: { status: "COMPLETED", completedAt: new Date(), updatedBy: actorId },
        select: sprintSelect,
      });
      return { sprint, movedIssueIds: moved.map((i) => i.id) };
    });
  },

  // Basic progress (ADR-0014, BR-7): counts + story-point sums grouped by status
  // over the sprint's non-deleted issues. Computed at read time; nothing stored.
  progressByStatus(sprintId: string) {
    return prisma.issue.groupBy({
      by: ["status"],
      // Subtasks excluded (26_subtasks BR-5). A sprint's committed scope is the
      // items the team committed to; counting their subtasks as well would turn
      // "12 issues this sprint" into "40" without a single extra commitment.
      // The point sums are unaffected either way — a subtask cannot carry
      // points (BR-6) — so this only fixes the counts.
      where: { sprintId, deletedAt: null, type: { not: "SUBTASK" } },
      _count: { _all: true },
      _sum: { storyPoints: true },
    });
  },

  // One page of a sprint's issues by the shared rank (ADR-0013), under the
  // page's filter (BR-13). Subtasks are not listed (26_subtasks BR-5): they
  // follow their parent into the sprint and are worked from the parent's page,
  // so a planning list showing both would plan the same work twice. Fetches
  // `take + 1` so the service can tell whether another page exists.
  listIssuesPage(
    projectId: string,
    sprintId: string,
    filter: IssueFilter,
    page: { cursor?: string; take: number },
  ) {
    return prisma.issue.findMany({
      where: planningWhere(projectId, sprintId, filter),
      select: issueCardSelect,
      orderBy: [{ rank: "asc" }, { id: "asc" }],
      take: page.take + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
  },

  countIssues(projectId: string, sprintId: string, filter: IssueFilter) {
    return prisma.issue.count({ where: planningWhere(projectId, sprintId, filter) });
  },

  // Open issues nobody owns, for the start dialog (BR-14). Same population as
  // the progress counts: no subtasks.
  unassignedOpen(sprintId: string) {
    return prisma.issue.count({
      where: {
        sprintId,
        deletedAt: null,
        type: { not: "SUBTASK" },
        status: { not: "DONE" },
        assigneeId: null,
      },
    });
  },

  // Return every issue in a sprint to the backlog (sprintId = null), keeping its
  // rank — used before deleting a planned sprint so issues are never stranded.
  // Returns the ids released, for the history rows. Subtasks are not listed:
  // a subtask's sprint is its parent's (26_subtasks BR-4).
  releaseIssues(sprintId: string, actorId: string): Promise<string[]> {
    return prisma.$transaction(async (tx) => {
      const released = await tx.issue.findMany({
        where: { sprintId, deletedAt: null, type: { not: "SUBTASK" } },
        select: { id: true },
      });
      await tx.issue.updateMany({
        where: { sprintId, deletedAt: null },
        data: { sprintId: null, updatedBy: actorId },
      });
      return released.map((i) => i.id);
    });
  },

  softDelete(id: string, actorId: string) {
    return prisma.sprint.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: actorId },
      select: sprintSelect,
    });
  },

  // Read a sprint's status guarding a move (BR-5 immutability): the caller needs
  // the target/source sprint's status before deciding whether a move is allowed.
  async statusOf(id: string): Promise<"PLANNED" | "ACTIVE" | "COMPLETED"> {
    const sprint = await prisma.sprint.findFirst({
      where: { id, deletedAt: null },
      select: { status: true },
    });
    if (!sprint) throw new NotFoundError("Sprint not found.");
    return sprint.status;
  },
};

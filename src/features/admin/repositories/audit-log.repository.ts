import { prisma } from "@/shared/lib/db";
import type { Prisma } from "@prisma/client";

// Public input type is plain-JSON, not Prisma.InputJsonValue — the caller
// (AuditLogService) has no reason to depend on a Prisma type. The cast to
// Prisma's JSON type happens here, at the one place allowed to know about
// Prisma (Feature Architecture §2).
export interface AuditLogListFilters {
  organizationId: string;
  action?: string;
  entityType?: string;
  /** Who did it: a user, rule or connection id (audit S-10). */
  actorId?: string;
  from?: Date;
  /** Inclusive (a date-time `to`). */
  to?: Date;
  /** Exclusive (the day after a day `to`, ADR-0081 §4). */
  before?: Date;
  skip: number;
  take: number;
}

export interface AuditLogInput {
  organizationId: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeData?: Record<string, unknown>;
  afterData?: Record<string, unknown>;
  /** Filled by AuditLogService; callers say which issue via entityId or afterData. */
  issueId?: string | null;
}

function toRow(input: AuditLogInput) {
  return {
    ...input,
    beforeData: input.beforeData as Prisma.InputJsonValue | undefined,
    afterData: input.afterData as Prisma.InputJsonValue | undefined,
  };
}

export const AuditLogRepository = {
  create(input: AuditLogInput) {
    return prisma.auditLog.create({ data: toRow(input) });
  },

  // One statement for an action that touches many entities, e.g. every
  // unfinished issue in a sprint that is being completed.
  createMany(inputs: AuditLogInput[]) {
    return prisma.auditLog.createMany({ data: inputs.map(toRow) });
  },

  /**
   * Whether this actor already wrote this action about this entity since
   * `since` — the once-a-day dedupe of management views (ADR-0096 §4). Served
   * by the (entityType, entityId, createdAt) index; `afterKey` narrows to one
   * value of the row's afterData.
   */
  async existsSince(q: {
    organizationId: string;
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    since: Date;
    afterKey?: { path: string; equals: string };
  }): Promise<boolean> {
    const row = await prisma.auditLog.findFirst({
      where: {
        entityType: q.entityType,
        entityId: q.entityId,
        createdAt: { gte: q.since },
        organizationId: q.organizationId,
        actorId: q.actorId,
        action: q.action,
        ...(q.afterKey ? { afterData: { path: [q.afterKey.path], equals: q.afterKey.equals } } : {}),
      },
      select: { id: true },
    });
    return row !== null;
  },

  // Filterable, paginated read (13_admin.md BR-2 read path). Org-scoped (F-1),
  // newest first, served by the (organizationId, createdAt) index. Returns the
  // page plus the total so the viewer can render pagination without loading all.
  async list(filters: AuditLogListFilters) {
    const where: Prisma.AuditLogWhereInput = {
      organizationId: filters.organizationId,
      ...(filters.action ? { action: filters.action } : {}),
      ...(filters.entityType ? { entityType: filters.entityType } : {}),
      ...(filters.actorId ? { actorId: filters.actorId } : {}),
      ...(filters.from || filters.to || filters.before
        ? {
            createdAt: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {}),
              ...(filters.before ? { lt: filters.before } : {}),
            },
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: filters.skip,
        take: filters.take,
      }),
      prisma.auditLog.count({ where }),
    ]);
    return { rows, total };
  },

  /**
   * Names for one page of the trail (ADR-0081 §2), one batched read per kind.
   * Deleted rows included on purpose: the trail outlives what it describes,
   * and "deleted the team Platform" needs Platform's name after the delete.
   * Every read is scoped to the organization, directly or through its project.
   * `deletedAt` (and the project's) come back so only live things get a link
   * (BR-2a): a link to a deleted issue would open a 404.
   */
  async names(organizationId: string, ids: AuditNameIds) {
    const some = <T>(list: string[], read: (ids: string[]) => Promise<T[]>) =>
      list.length === 0 ? Promise.resolve([] as T[]) : read(list);
    const inOrgProject = { project: { organizationId } };

    const [users, rules, connections, issues, projects, members, teams, sprints, labels, components, fields, organization] =
      await Promise.all([
        some(ids.users, (inIds) =>
          prisma.user.findMany({
            where: { organizationId, id: { in: inIds } },
            select: { id: true, name: true, avatarUrl: true, deletedAt: true },
          }),
        ),
        some(ids.actors, (inIds) =>
          prisma.automationRule.findMany({
            where: { organizationId, id: { in: inIds } },
            select: { id: true, name: true },
          }),
        ),
        some(ids.actors, (inIds) =>
          prisma.codeConnection.findMany({
            where: { organizationId, id: { in: inIds } },
            select: { id: true, name: true },
          }),
        ),
        some(ids.issues, (inIds) =>
          prisma.issue.findMany({
            where: { id: { in: inIds }, ...inOrgProject },
            select: { id: true, key: true, projectId: true, deletedAt: true, project: { select: { deletedAt: true } } },
          }),
        ),
        some(ids.projects, (inIds) =>
          prisma.project.findMany({
            where: { organizationId, id: { in: inIds } },
            select: { id: true, name: true, deletedAt: true },
          }),
        ),
        some(ids.members, (inIds) =>
          prisma.projectMember.findMany({
            where: { id: { in: inIds }, ...inOrgProject },
            select: { id: true, userId: true, projectId: true, deletedAt: true, project: { select: { deletedAt: true } } },
          }),
        ),
        some(ids.teams, (inIds) =>
          prisma.team.findMany({
            where: { organizationId, id: { in: inIds } },
            select: { id: true, name: true, deletedAt: true },
          }),
        ),
        some(ids.sprints, (inIds) =>
          prisma.sprint.findMany({
            where: { id: { in: inIds }, ...inOrgProject },
            select: { id: true, name: true, projectId: true, deletedAt: true, project: { select: { deletedAt: true } } },
          }),
        ),
        some(ids.labels, (inIds) =>
          prisma.label.findMany({
            where: { organizationId, id: { in: inIds } },
            select: { id: true, name: true, deletedAt: true },
          }),
        ),
        some(ids.components, (inIds) =>
          prisma.component.findMany({
            where: { id: { in: inIds }, ...inOrgProject },
            select: { id: true, name: true, projectId: true, deletedAt: true, project: { select: { deletedAt: true } } },
          }),
        ),
        some(ids.fields, (inIds) =>
          prisma.customFieldDefinition.findMany({
            where: { organizationId, id: { in: inIds } },
            select: { id: true, name: true, deletedAt: true },
          }),
        ),
        ids.organization
          ? prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } })
          : Promise.resolve(null),
      ]);

    return {
      users,
      rules,
      connections,
      issues,
      projects,
      members,
      teams,
      sprints,
      labels,
      components,
      fields,
      organizationName: organization?.name ?? null,
    };
  },
};

/** The ids one page of the trail mentions, by kind. */
export interface AuditNameIds {
  /** Every non-null actorId — a user, a rule or a connection (ADR-0050 §4). */
  actors: string[];
  /** Actors plus the users the rows name. */
  users: string[];
  issues: string[];
  projects: string[];
  members: string[];
  teams: string[];
  sprints: string[];
  labels: string[];
  components: string[];
  fields: string[];
  organization: boolean;
}

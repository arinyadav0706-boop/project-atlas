import type { Actor } from "@/shared/types/actor";
import { AdminCapability, requireCapability } from "@/features/admin/authz/capabilities";
import {
  AuditLogRepository,
  type AuditLogInput,
  type AuditNameIds,
} from "@/features/admin/repositories/audit-log.repository";
import type { AuditActorDto, AuditLogPageDto } from "@/features/admin/types/admin.types";
import type { AuditLogQuery } from "@/features/admin/validation/admin.schemas";
import { auditEntityLabel } from "@/features/admin/audit/audit-actions";
import { auditRange } from "@/features/admin/lib/audit-range";
import { auditEntityHref, type AuditHrefRefs } from "@/features/admin/lib/audit-href";
import {
  auditSummary,
  entityNameOf,
  type AuditNameMaps,
  type AuditRowInput,
} from "@/features/admin/lib/audit-sentence";

type JsonRecord = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

/** Every id a page of rows mentions, by the kind of row it would be found in. */
export function auditIdsOf(rows: (AuditRowInput & { actorId: string | null })[]): AuditNameIds {
  const sets = {
    actors: new Set<string>(),
    users: new Set<string>(),
    issues: new Set<string>(),
    projects: new Set<string>(),
    members: new Set<string>(),
    teams: new Set<string>(),
    sprints: new Set<string>(),
    labels: new Set<string>(),
    components: new Set<string>(),
    fields: new Set<string>(),
  };
  let organization = false;
  const add = (set: Set<string>, value: unknown) => {
    const s = str(value);
    if (s) set.add(s);
  };
  const ENTITY_SET: Record<string, Set<string>> = {
    Issue: sets.issues,
    User: sets.users,
    Project: sets.projects,
    ProjectMember: sets.members,
    Team: sets.teams,
    Sprint: sets.sprints,
    Label: sets.labels,
    Component: sets.components,
    CustomFieldDefinition: sets.fields,
  };
  for (const row of rows) {
    const before = row.beforeData ?? {};
    const after = row.afterData ?? {};
    if (row.actorId) {
      sets.actors.add(row.actorId);
      sets.users.add(row.actorId);
    }
    const own = ENTITY_SET[row.entityType];
    // A sign-in refusal's entityId is the email typed, not an id.
    if (own && !(row.entityType === "User" && row.entityId.includes("@"))) own.add(row.entityId);
    if (row.entityType === "Organization") organization = true;
    for (const data of [before, after]) {
      add(sets.users, data.userId);
      add(sets.users, data.assigneeId);
      add(sets.users, data.requesterId);
      add(sets.issues, data.issueId);
      add(sets.projects, data.projectId);
      add(sets.sprints, data.sprintId);
    }
  }
  return {
    actors: [...sets.actors],
    users: [...sets.users],
    issues: [...sets.issues],
    projects: [...sets.projects],
    members: [...sets.members],
    teams: [...sets.teams],
    sprints: [...sets.sprints],
    labels: [...sets.labels],
    components: [...sets.components],
    fields: [...sets.fields],
    organization,
  };
}

// Other features depend on this service, never on AuditLogRepository
// directly (Feature Architecture §4 — cross-feature calls go through a
// service, not another feature's repository). The Prisma-specific JSON
// type stays inside the repository (Feature Architecture §2 — Prisma
// imported only in *.repository.ts files); this service's public shape is
// a plain JSON-compatible type.
/**
 * The issue an event is about, so one issue's Activity tab is one indexed read
 * (ADR-0061). Comment, attachment and work-log rows keep their own id in
 * entityId and name the issue in afterData. An event that names no issue
 * stays out of every issue's history, silently, so a new kind of issue event
 * needs a test that it shows there.
 */
export function issueIdOf(input: AuditLogInput): string | null {
  if (input.entityType === "Issue") return input.entityId;
  const named = input.afterData?.issueId;
  return typeof named === "string" && named.length > 0 ? named : null;
}

function withIssue(input: AuditLogInput): AuditLogInput {
  return { ...input, issueId: input.issueId ?? issueIdOf(input) };
}

export const AuditLogService = {
  record(input: AuditLogInput) {
    return AuditLogRepository.create(withIssue(input));
  },

  async recordMany(inputs: AuditLogInput[]) {
    if (inputs.length > 0) await AuditLogRepository.createMany(inputs.map(withIssue));
  },

  /** Has this actor already recorded this about this entity since `since`? (ADR-0096 §4) */
  existsSince(q: Parameters<typeof AuditLogRepository.existsSince>[0]): Promise<boolean> {
    return AuditLogRepository.existsSince(q);
  },

  // The read path (13_admin.md BR-2, VIEW_AUDIT_LOG). Org-scoped (F-1),
  // filterable, paginated — never loads the whole trail at once.
  async list(actor: Actor, query: AuditLogQuery): Promise<AuditLogPageDto> {
    requireCapability(actor, AdminCapability.VIEW_AUDIT_LOG);

    const { rows, total } = await AuditLogRepository.list({
      organizationId: actor.organizationId,
      action: query.action,
      entityType: query.entityType,
      actorId: query.actorId,
      ...auditRange(query),
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });

    const inputs = rows.map((row) => ({
      row,
      input: {
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        beforeData: (row.beforeData as JsonRecord | null) ?? null,
        afterData: (row.afterData as JsonRecord | null) ?? null,
        actorId: row.actorId,
      },
    }));

    // ADR-0081 §2: one batched read per kind for the whole page.
    const found = await AuditLogRepository.names(
      actor.organizationId,
      auditIdsOf(inputs.map((i) => i.input)),
    );
    const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
    const people = byId(found.users);
    const rules = byId(found.rules);
    const connections = byId(found.connections);
    const names: AuditNameMaps = {
      users: new Map(found.users.map((u) => [u.id, u.name])),
      issues: new Map(found.issues.map((i) => [i.id, i.key])),
      projects: new Map(found.projects.map((p) => [p.id, p.name])),
      members: new Map(found.members.map((m) => [m.id, { userId: m.userId, projectId: m.projectId }])),
      teams: new Map(found.teams.map((x) => [x.id, x.name])),
      sprints: new Map(found.sprints.map((x) => [x.id, x.name])),
      labels: new Map(found.labels.map((x) => [x.id, x.name])),
      components: new Map(found.components.map((x) => [x.id, x.name])),
      fields: new Map(found.fields.map((x) => [x.id, x.name])),
      organization: found.organizationName,
    };

    // Names include deleted rows; links don't (BR-2a) — nor anything in a deleted project.
    const live = <T extends { deletedAt: Date | null; project?: { deletedAt: Date | null } }>(rows: T[]) =>
      rows.filter((r) => r.deletedAt === null && (r.project?.deletedAt ?? null) === null);
    const refs: AuditHrefRefs = {
      issueProject: new Map(live(found.issues).map((i) => [i.id, i.projectId])),
      projects: new Set(live(found.projects).map((p) => p.id)),
      // A removed member still has a project whose members page tells the story.
      memberProject: new Map(
        found.members.filter((m) => m.project.deletedAt === null).map((m) => [m.id, m.projectId]),
      ),
      sprintProject: new Map(live(found.sprints).map((x) => [x.id, x.projectId])),
      componentProject: new Map(live(found.components).map((x) => [x.id, x.projectId])),
      labels: new Set(live(found.labels).map((x) => x.id)),
      users: new Map(live(found.users).map((u) => [u.id, u.name])),
      teams: new Set(live(found.teams).map((x) => x.id)),
      fields: new Set(live(found.fields).map((x) => x.id)),
    };

    // A rule's writes carry the rule's id, a merge transition the
    // connection's (ADR-0050 §4, 34/BR-7); anything else is a person.
    const actorOf = (actorId: string | null): AuditActorDto => {
      if (!actorId) return { kind: "SYSTEM", id: null, name: "System", avatarUrl: null };
      const rule = rules.get(actorId);
      if (rule) return { kind: "AUTOMATION", id: rule.id, name: rule.name, avatarUrl: null };
      const connection = connections.get(actorId);
      if (connection) {
        return { kind: "CONNECTION", id: connection.id, name: connection.name, avatarUrl: null };
      }
      const person = people.get(actorId);
      return {
        kind: "USER",
        id: actorId,
        name: person?.name ?? "a removed user",
        avatarUrl: person?.avatarUrl ?? null,
      };
    };

    return {
      data: inputs.map(({ row, input }) => ({
        id: row.id,
        actorId: row.actorId,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        beforeData: input.beforeData,
        afterData: input.afterData,
        createdAt: row.createdAt.toISOString(),
        actor: actorOf(row.actorId),
        entity: {
          type: row.entityType,
          label: auditEntityLabel(row.entityType),
          name: entityNameOf(input, names),
          href: auditEntityHref(input, refs),
        },
        summary: auditSummary(input, names),
      })),
      pagination: { page: query.page, pageSize: query.pageSize, total },
    };
  },
};

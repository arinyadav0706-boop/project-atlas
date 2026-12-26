import type { Actor } from "@/shared/types/actor";
import { zoneInForce } from "@/shared/lib/org-day";
import { ConflictError, NotFoundError, ValidationError } from "@/shared/lib/errors";
import { AdminCapability, requireCapability } from "@/features/admin/authz/capabilities";
import { AuditAction } from "@/features/admin/audit/audit-actions";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { addDays, fromIsoDate, todayIn } from "@/features/timesheets/lib/period";
import { ClientRepository } from "@/features/timesheets/repositories/client.repository";
import {
  TimesheetAdminRepository,
  type ActivityData,
  type AdminActivityRecord,
} from "@/features/timesheets/repositories/timesheet-admin.repository";
import { loadContext } from "@/features/timesheets/services/timesheet.service";
import type {
  AdminActivitiesDto,
  AdminActivityDto,
  AdminClientDto,
  AdminClientPageDto,
  ClientOptionDto,
} from "@/features/timesheets/types/timesheet-admin.types";
import {
  ACTIVITY_CAP,
  CATEGORY_CAP,
  CLIENT_PICKER_LIMIT,
  type ActivityInput,
  type ActivityPatch,
  type CategoryInput,
  type CategoryPatch,
  type ClientInput,
  type ClientPatch,
  type ClientsQuery,
} from "@/features/timesheets/validation/timesheet-admin.schemas";

// Admin → Timesheets: activities, categories and clients
// (39_timesheet_admin.md BR-1..BR-17, ADR-0084 §1–§4). Every method but the
// member-facing client picker requires MANAGE_TIMESHEETS (BR-1).

function guard(actor: Actor): void {
  requireCapability(actor, AdminCapability.MANAGE_TIMESHEETS);
}

function audit(
  actor: Actor,
  action: AuditAction,
  entityType: string,
  entityId: string,
  data: { before?: Record<string, unknown>; after?: Record<string, unknown> },
) {
  return AuditLogService.record({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action,
    entityType,
    entityId,
    beforeData: data.before,
    afterData: data.after,
  });
}

// BR-8: the unique names cover archived rows, so a clash with one is offered
// back as "Restore" rather than a dead end.
function nameTaken(kind: "activity" | "category" | "client", hit: { id: string; name: string; archivedAt: Date | null }): never {
  const noun = kind === "category" ? "A category" : kind === "client" ? "A client" : "An activity";
  if (hit.archivedAt) {
    throw new ConflictError(`${noun} called "${hit.name}" is archived. Restore it instead.`, {
      archived: { kind, id: hit.id, name: hit.name },
    });
  }
  throw new ConflictError(`${noun} called "${hit.name}" already exists.`);
}

function activitySnapshot(a: AdminActivityRecord): Record<string, unknown> {
  return {
    name: a.name,
    categoryId: a.categoryId,
    description: a.description,
    billable: a.billable,
    notesRequired: a.notesRequired,
    requiresProject: a.requiresProject,
    requiresClient: a.requiresClient,
    visibleToAllTeams: a.visibleToAllTeams,
    teamIds: a.teams.map((t) => t.teamId),
  };
}

async function assertTeams(organizationId: string, teamIds: string[]): Promise<void> {
  const unique = [...new Set(teamIds)];
  const found = await TimesheetAdminRepository.teamsInOrg(organizationId, unique);
  if (found.length !== unique.length) throw new ValidationError("A chosen team doesn't exist.");
}

async function liveCategory(organizationId: string, categoryId: string) {
  const category = await TimesheetAdminRepository.findCategory(organizationId, categoryId);
  if (!category) throw new NotFoundError("Category not found.");
  if (category.archivedAt) throw new ConflictError(`"${category.name}" is archived. Restore it first.`);
  return category;
}

function moved<T extends { id: string }>(list: T[], id: string, dir: "up" | "down"): string[] | null {
  const ids = list.map((x) => x.id);
  const i = ids.indexOf(id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  return ids;
}

function encodeCursor(value: { n: string; i: string }): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decodeCursor(cursor: string | undefined): { name: string; id: string } | undefined {
  if (!cursor) return undefined;
  try {
    const v: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (v && typeof v === "object" && "n" in v && "i" in v && typeof v.n === "string" && typeof v.i === "string") {
      return { name: v.n, id: v.i };
    }
  } catch {
    // An unreadable cursor starts from the top rather than failing the page.
  }
  return undefined;
}

type ClientRow = NonNullable<Awaited<ReturnType<typeof ClientRepository.findById>>>;

function toClientDto(c: ClientRow): AdminClientDto {
  return {
    id: c.id,
    name: c.name,
    currency: c.currency,
    defaultBillable: c.defaultBillable,
    archived: c.archivedAt !== null,
    projectCount: c._count.projects,
    projects: c.projects,
  };
}

export const TimesheetAdminService = {
  // ── Activities ────────────────────────────────────────────────────────────

  async activities(actor: Actor): Promise<AdminActivitiesDto> {
    guard(actor);
    const ctx = await loadContext(actor.organizationId);
    // The organization's today (ADR-0095).
    const today = todayIn(zoneInForce(ctx.policies));
    const since = fromIsoDate(addDays(today, -29));
    const [categories, usage, teams] = await Promise.all([
      TimesheetAdminRepository.catalogue(actor.organizationId),
      TimesheetAdminRepository.usageSince(actor.organizationId, since),
      TimesheetAdminRepository.orgTeams(actor.organizationId),
    ]);
    const ids = categories.flatMap((c) => c.activities.map((a) => a.id));
    const pins = await TimesheetAdminRepository.pinnedCounts(ids);
    const usageBy = new Map(usage.map((u) => [u.activityId, u._sum.minutes ?? 0]));
    const pinsBy = new Map(pins.map((p) => [p.activityId, p._count._all]));
    const teamName = new Map(teams.map((t) => [t.id, t.name]));

    const toDto = (a: AdminActivityRecord): AdminActivityDto => ({
      id: a.id,
      categoryId: a.categoryId,
      name: a.name,
      description: a.description,
      billable: a.billable,
      notesRequired: a.notesRequired,
      requiresProject: a.requiresProject,
      requiresClient: a.requiresClient,
      visibleToAllTeams: a.visibleToAllTeams,
      teams: a.teams.flatMap((t) => {
        const name = teamName.get(t.teamId);
        return name ? [{ id: t.teamId, name }] : [];
      }),
      archived: a.archivedAt !== null,
      usageMinutes30d: usageBy.get(a.id) ?? 0,
      pinnedCount: pinsBy.get(a.id) ?? 0,
    });

    const dtos = categories.map((c) => ({
      id: c.id,
      name: c.name,
      position: c.position,
      archived: c.archivedAt !== null,
      activeCount: c.activities.filter((a) => !a.archivedAt).length,
      activities: c.activities.map(toDto),
    }));
    const live = dtos.filter((c) => !c.archived).flatMap((c) => c.activities.filter((a) => !a.archived));
    const archived = dtos.flatMap((c) => c.activities.filter((a) => a.archived || c.archived));
    return {
      categories: dtos,
      summary: {
        active: live.length,
        categories: dtos.filter((c) => !c.archived && c.activeCount > 0).length,
        clientRequired: live.filter((a) => a.requiresClient).length,
        archived: archived.length,
        archivedNames: archived.slice(0, 3).map((a) => a.name),
      },
      teams,
      usageWindow: { from: addDays(today, -29), to: today },
    };
  },

  async createActivity(actor: Actor, input: ActivityInput): Promise<{ id: string }> {
    guard(actor);
    if ((await TimesheetAdminRepository.countActivities(actor.organizationId)) >= ACTIVITY_CAP) {
      throw new ValidationError(`An organization can have up to ${ACTIVITY_CAP} activities, archived ones included.`);
    }
    await liveCategory(actor.organizationId, input.categoryId);
    const clash = await TimesheetAdminRepository.findActivityByName(input.categoryId, input.name);
    if (clash) nameTaken("activity", clash);
    const teamIds = input.visibleToAllTeams ? [] : input.teamIds;
    await assertTeams(actor.organizationId, teamIds);
    const position = (await TimesheetAdminRepository.lastPosition({ categoryId: input.categoryId })) + 1;
    const row = await TimesheetAdminRepository.createActivity({
      organizationId: actor.organizationId,
      categoryId: input.categoryId,
      name: input.name,
      description: input.description,
      billable: input.billable,
      notesRequired: input.notesRequired,
      requiresProject: input.requiresProject,
      requiresClient: input.requiresClient,
      visibleToAllTeams: input.visibleToAllTeams,
      position,
      teamIds,
      actorId: actor.userId,
    });
    await audit(actor, AuditAction.ACTIVITY_CREATED, "Activity", row.id, {
      after: { ...input, teamIds },
    });
    return row;
  },

  async updateActivity(actor: Actor, activityId: string, patch: ActivityPatch): Promise<{ id: string }> {
    guard(actor);
    const current = await TimesheetAdminRepository.findActivity(actor.organizationId, activityId);
    if (!current) throw new NotFoundError("Activity not found.");

    if (patch.archived !== undefined) {
      if (patch.archived === (current.archivedAt !== null)) return { id: activityId };
      if (!patch.archived) {
        const category = await TimesheetAdminRepository.findCategory(actor.organizationId, current.categoryId);
        if (category?.archivedAt) throw new ConflictError(`Restore the "${category.name}" category first.`);
      }
      await TimesheetAdminRepository.updateActivity(activityId, { archivedAt: patch.archived ? new Date() : null }, undefined, actor.userId);
      await audit(actor, patch.archived ? AuditAction.ACTIVITY_ARCHIVED : AuditAction.ACTIVITY_RESTORED, "Activity", activityId, {
        after: { name: current.name },
      });
      return { id: activityId };
    }

    if (patch.move) {
      const order = moved(await TimesheetAdminRepository.siblings(current.categoryId), activityId, patch.move);
      if (order) {
        await TimesheetAdminRepository.renumber("activity", order, actor.userId);
        await audit(actor, AuditAction.ACTIVITY_UPDATED, "Activity", activityId, { after: { name: current.name, moved: patch.move } });
      }
      return { id: activityId };
    }

    const data: ActivityData = {};
    const categoryId = patch.categoryId ?? current.categoryId;
    if (patch.categoryId && patch.categoryId !== current.categoryId) {
      await liveCategory(actor.organizationId, patch.categoryId);
      data.categoryId = patch.categoryId;
      data.position = (await TimesheetAdminRepository.lastPosition({ categoryId: patch.categoryId })) + 1;
    }
    const name = patch.name ?? current.name;
    if (name.toLowerCase() !== current.name.toLowerCase() || categoryId !== current.categoryId) {
      const clash = await TimesheetAdminRepository.findActivityByName(categoryId, name);
      if (clash && clash.id !== activityId) nameTaken("activity", clash);
    }
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.description !== undefined) data.description = patch.description;
    if (patch.billable !== undefined) data.billable = patch.billable;
    if (patch.notesRequired !== undefined) data.notesRequired = patch.notesRequired;
    if (patch.requiresProject !== undefined) data.requiresProject = patch.requiresProject;
    if (patch.requiresClient !== undefined) data.requiresClient = patch.requiresClient;
    let teamIds: string[] | undefined;
    if (patch.visibleToAllTeams !== undefined) {
      data.visibleToAllTeams = patch.visibleToAllTeams;
      teamIds = patch.visibleToAllTeams ? [] : (patch.teamIds ?? current.teams.map((t) => t.teamId));
    } else if (patch.teamIds !== undefined && !current.visibleToAllTeams) {
      teamIds = patch.teamIds;
    }
    if (teamIds) await assertTeams(actor.organizationId, teamIds);
    if (teamIds && !data.visibleToAllTeams && !current.visibleToAllTeams && teamIds.length === 0) {
      throw new ValidationError("Choose at least one team.");
    }

    await TimesheetAdminRepository.updateActivity(activityId, data, teamIds, actor.userId);
    const after = await TimesheetAdminRepository.findActivity(actor.organizationId, activityId);
    await audit(actor, AuditAction.ACTIVITY_UPDATED, "Activity", activityId, {
      before: activitySnapshot(current),
      after: after ? activitySnapshot(after) : undefined,
    });
    return { id: activityId };
  },

  // ── Categories ────────────────────────────────────────────────────────────

  async createCategory(actor: Actor, input: CategoryInput): Promise<{ id: string }> {
    guard(actor);
    if ((await TimesheetAdminRepository.countCategories(actor.organizationId)) >= CATEGORY_CAP) {
      throw new ValidationError(`An organization can have up to ${CATEGORY_CAP} categories.`);
    }
    const clash = await TimesheetAdminRepository.findCategoryByName(actor.organizationId, input.name);
    if (clash) nameTaken("category", clash);
    const position = (await TimesheetAdminRepository.lastPosition({ organizationId: actor.organizationId, category: true })) + 1;
    const row = await TimesheetAdminRepository.createCategory({
      organizationId: actor.organizationId,
      name: input.name,
      position,
      actorId: actor.userId,
    });
    await audit(actor, AuditAction.ACTIVITY_CATEGORY_CREATED, "ActivityCategory", row.id, { after: { name: input.name } });
    return row;
  },

  async updateCategory(actor: Actor, categoryId: string, patch: CategoryPatch): Promise<{ id: string }> {
    guard(actor);
    const current = await TimesheetAdminRepository.findCategory(actor.organizationId, categoryId);
    if (!current) throw new NotFoundError("Category not found.");

    if (patch.archived !== undefined) {
      if (patch.archived === (current.archivedAt !== null)) return { id: categoryId };
      if (patch.archived && current._count.activities > 0) {
        const n = current._count.activities;
        throw new ConflictError(`Move or archive its ${n} ${n === 1 ? "activity" : "activities"} first.`);
      }
      await TimesheetAdminRepository.updateCategory(categoryId, { archivedAt: patch.archived ? new Date() : null }, actor.userId);
      await audit(
        actor,
        patch.archived ? AuditAction.ACTIVITY_CATEGORY_ARCHIVED : AuditAction.ACTIVITY_CATEGORY_RESTORED,
        "ActivityCategory",
        categoryId,
        { after: { name: current.name } },
      );
      return { id: categoryId };
    }

    if (patch.move) {
      const order = moved(await TimesheetAdminRepository.categoriesInOrder(actor.organizationId), categoryId, patch.move);
      if (order) {
        await TimesheetAdminRepository.renumber("category", order, actor.userId);
        await audit(actor, AuditAction.ACTIVITY_CATEGORY_UPDATED, "ActivityCategory", categoryId, {
          after: { name: current.name, moved: patch.move },
        });
      }
      return { id: categoryId };
    }

    if (patch.name !== undefined && patch.name !== current.name) {
      const clash = await TimesheetAdminRepository.findCategoryByName(actor.organizationId, patch.name);
      if (clash && clash.id !== categoryId) nameTaken("category", clash);
      await TimesheetAdminRepository.updateCategory(categoryId, { name: patch.name }, actor.userId);
      await audit(actor, AuditAction.ACTIVITY_CATEGORY_UPDATED, "ActivityCategory", categoryId, {
        before: { name: current.name },
        after: { name: patch.name },
      });
    }
    return { id: categoryId };
  },

  // ── Clients ───────────────────────────────────────────────────────────────

  async clients(actor: Actor, query: ClientsQuery): Promise<AdminClientPageDto> {
    guard(actor);
    const after = decodeCursor(query.cursor);
    const [[rows, total], summary] = await Promise.all([
      ClientRepository.list({
        organizationId: actor.organizationId,
        archived: query.status === "archived",
        q: query.q,
        after,
        take: query.limit,
      }),
      ClientRepository.summary(actor.organizationId),
    ]);
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map(toClientDto),
      nextCursor: rows.length > query.limit && last ? encodeCursor({ n: last.name, i: last.id }) : null,
      total,
      summary,
    };
  },

  async createClient(actor: Actor, input: ClientInput): Promise<AdminClientDto> {
    guard(actor);
    const clash = await ClientRepository.findByName(actor.organizationId, input.name);
    if (clash) nameTaken("client", clash);
    const row = await ClientRepository.create({ organizationId: actor.organizationId, ...input, actorId: actor.userId });
    await audit(actor, AuditAction.CLIENT_CREATED, "Client", row.id, { after: { ...input } });
    const fresh = await ClientRepository.findById(actor.organizationId, row.id);
    return toClientDto(fresh!);
  },

  async updateClient(actor: Actor, clientId: string, patch: ClientPatch): Promise<AdminClientDto> {
    guard(actor);
    const current = await ClientRepository.findById(actor.organizationId, clientId);
    if (!current) throw new NotFoundError("Client not found.");

    if (patch.archived !== undefined) {
      if (patch.archived !== (current.archivedAt !== null)) {
        await ClientRepository.update(clientId, { archivedAt: patch.archived ? new Date() : null }, actor.userId);
        await audit(actor, patch.archived ? AuditAction.CLIENT_ARCHIVED : AuditAction.CLIENT_RESTORED, "Client", clientId, {
          after: { name: current.name },
        });
      }
    } else {
      if (patch.name !== undefined && patch.name.toLowerCase() !== current.name.toLowerCase()) {
        const clash = await ClientRepository.findByName(actor.organizationId, patch.name);
        if (clash && clash.id !== clientId) nameTaken("client", clash);
      }
      const data = {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
        ...(patch.defaultBillable !== undefined ? { defaultBillable: patch.defaultBillable } : {}),
      };
      await ClientRepository.update(clientId, data, actor.userId);
      await audit(actor, AuditAction.CLIENT_UPDATED, "Client", clientId, {
        before: { name: current.name, currency: current.currency, defaultBillable: current.defaultBillable },
        after: { name: current.name, currency: current.currency, defaultBillable: current.defaultBillable, ...data },
      });
    }
    const fresh = await ClientRepository.findById(actor.organizationId, clientId);
    return toClientDto(fresh!);
  },

  // Any member: the active clients a row or a project may be tagged with
  // (39 BR-2, BR-16). At most 20.
  async clientOptions(actor: Actor, q: string): Promise<ClientOptionDto[]> {
    return ClientRepository.picker(actor.organizationId, q, CLIENT_PICKER_LIMIT);
  },

  // A project's client as Project settings shows it, archived or not (BR-13).
  async clientSummary(actor: Actor, clientId: string | null): Promise<{ id: string; name: string; archived: boolean; defaultBillable: boolean } | null> {
    if (!clientId) return null;
    const c = await ClientRepository.findById(actor.organizationId, clientId);
    return c ? { id: c.id, name: c.name, archived: c.archivedAt !== null, defaultBillable: c.defaultBillable } : null;
  },

  // Project settings may only pick an active client of the same org (BR-15).
  async assertActiveClient(organizationId: string, clientId: string): Promise<void> {
    const c = await ClientRepository.findById(organizationId, clientId);
    if (!c) throw new ValidationError("That client doesn't exist.");
    if (c.archivedAt) throw new ValidationError(`${c.name} is archived. Restore it first.`);
  },
};

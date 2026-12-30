import type { Actor } from "@/shared/types/actor";
import { NotFoundError, ValidationError } from "@/shared/lib/errors";
import { AdminCapability, requireCapability } from "@/features/admin/authz/capabilities";
import { AuditAction } from "@/features/admin/audit/audit-actions";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { TeamRepository } from "@/features/teams/repositories/team.repository";
import { PeopleVisibility } from "@/features/authorization/services/people-visibility.service";
import { selfAndDescendants, treeRows } from "@/features/teams/lib/team-tree";
import {
  TEAM_CHILD_NAMES,
  TEAM_OPTION_PAGE_SIZE,
  TEAM_PAGE_SIZE,
  type MyTeamDto,
  type TeamDetailDto,
  type TeamListItemDto,
  type TeamOptionDto,
  type TeamOptionPageDto,
  type TeamPageDto,
  type TeamTreeRowDto,
} from "@/features/teams/types/team.types";
import type {
  CreateTeamInput,
  TeamListQuery,
  TeamParentOptionsQuery,
  UpdateTeamInput,
} from "@/features/teams/validation/team.schemas";

// Business rules from docs/02_Modules/20_teams.md (ADR-0031/0032). Admin RBAC via
// the MANAGE_TEAMS capability; hierarchy integrity + tenant scope enforced here.

type HierRow = { id: string; parentTeamId: string | null; managerId: string | null };

// Would setting team `teamId`'s parent to `parentId` create a cycle? True if
// teamId is an ancestor-or-self of parentId (walking parentId upward).
function wouldCycle(teamId: string, parentId: string, rows: HierRow[]): boolean {
  const parentOf = new Map(rows.map((r) => [r.id, r.parentTeamId]));
  let cur: string | null = parentId;
  const seen = new Set<string>();
  while (cur) {
    if (cur === teamId) return true;
    if (seen.has(cur)) break; // pre-existing cycle guard (shouldn't happen)
    seen.add(cur);
    cur = parentOf.get(cur) ?? null;
  }
  return false;
}

type ListRow = Awaited<ReturnType<typeof TeamRepository.listRowsByIds>>[number];
type SubTeams = { names: string[]; count: number };

// Each team's live sub-teams by name, from the lean rows already in hand.
function subTeamsOf(rows: { id: string; name: string; parentTeamId: string | null }[]): Map<string, SubTeams> {
  const names = new Map<string, string[]>();
  for (const r of rows) {
    if (!r.parentTeamId) continue;
    const list = names.get(r.parentTeamId) ?? [];
    list.push(r.name);
    names.set(r.parentTeamId, list);
  }
  const out = new Map<string, SubTeams>();
  for (const [id, list] of names) {
    list.sort((a, b) => a.localeCompare(b));
    out.set(id, { names: list.slice(0, TEAM_CHILD_NAMES), count: list.length });
  }
  return out;
}

function toListItem(t: ListRow, sub: SubTeams | undefined): TeamListItemDto {
  return {
    id: t.id,
    name: t.name,
    manager: t.manager ? { id: t.manager.id, name: t.manager.name, avatarUrl: t.manager.avatarUrl } : null,
    parentTeamId: t.parentTeamId,
    parentTeamName: t.parentTeam?.name ?? null,
    memberCount: t._count.memberships,
    childTeamNames: sub?.names ?? [],
    childTeamCount: sub?.count ?? 0,
  };
}

// A page past the last reads the last, as a deletion can leave one behind.
function clampPage(page: number, total: number, pageSize: number): number {
  return Math.min(Math.max(1, page), Math.max(1, Math.ceil(total / pageSize)));
}

async function assertInOrg(id: string, organizationId: string, label: string): Promise<void> {
  const found = await TeamRepository.activeUserInOrg(id, organizationId);
  if (!found) throw new ValidationError(`That ${label} isn't an active person in this organization.`);
}

async function requireTeam(id: string, actor: Actor) {
  const team = await TeamRepository.findById(id);
  if (!team || team.organizationId !== actor.organizationId) {
    throw new NotFoundError("Team not found.");
  }
  return team;
}

export const TeamService = {
  // A team and every team above it (ADR-0032), for "visible to a team includes
  // its sub-teams" checks (39 BR-6). No capability: it reveals no names.
  async ancestorTeamIds(organizationId: string, teamId: string): Promise<string[]> {
    const rows = await TeamRepository.hierarchyRows(organizationId);
    const parentOf = new Map(rows.map((r) => [r.id, r.parentTeamId]));
    const out: string[] = [];
    let cur: string | null = teamId;
    while (cur && !out.includes(cur)) {
      out.push(cur);
      cur = parentOf.get(cur) ?? null;
    }
    return out;
  },

  // Admin Teams' page (20_teams BR-12, FILT-31). The tree is drawn from the
  // lean hierarchy rows, so a page never strands a sub-team away from its
  // parent; only the page's rows read their manager, parent and counts.
  async page(actor: Actor, query: Partial<TeamListQuery> = {}): Promise<TeamPageDto> {
    requireCapability(actor, AdminCapability.MANAGE_TEAMS);
    const pageSize = query.pageSize ?? TEAM_PAGE_SIZE;
    const q = query.q || undefined;
    const lean = await TeamRepository.hierarchyRows(actor.organizationId);
    const subTeams = subTeamsOf(lean);

    if (q) {
      const total = await TeamRepository.searchCount(actor.organizationId, q);
      const page = clampPage(query.page ?? 1, total, pageSize);
      const found = await TeamRepository.searchPage(actor.organizationId, q, {
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
      const rows = found.map((t) => ({ team: toListItem(t, subTeams.get(t.id)), depth: 0, hasChildren: false }));
      return { rows, total, page, pageSize, teamCount: lean.length };
    }

    const tree = treeRows(lean, new Set(query.collapsed ?? []));
    const page = clampPage(query.page ?? 1, tree.length, pageSize);
    const slice = tree.slice((page - 1) * pageSize, page * pageSize);
    const found = await TeamRepository.listRowsByIds(
      actor.organizationId,
      slice.map((r) => r.team.id),
    );
    const byId = new Map(found.map((t) => [t.id, t]));
    // A team deleted between the two reads drops out of the page.
    const rows: TeamTreeRowDto[] = slice.flatMap((r) => {
      const t = byId.get(r.team.id);
      return t ? [{ team: toListItem(t, subTeams.get(t.id)), depth: r.depth, hasChildren: r.hasChildren }] : [];
    });
    return { rows, total: tree.length, page, pageSize, teamCount: lean.length };
  },

  // The Parent team picker (BR-4, BR-12): the team being edited and every
  // team under it are left out on the server, so a cut page can't offer a
  // cycle. `ids` names the chosen parent past the page.
  async parentOptions(actor: Actor, query: Partial<TeamParentOptionsQuery> = {}): Promise<TeamOptionPageDto> {
    requireCapability(actor, AdminCapability.MANAGE_TEAMS);
    const take = query.take ?? TEAM_OPTION_PAGE_SIZE;
    const exclude = query.teamId
      ? [...selfAndDescendants(query.teamId, await TeamRepository.hierarchyRows(actor.organizationId))]
      : [];
    const ids = query.ids ?? [];
    const [rows, chosen] = await Promise.all([
      TeamRepository.parentOptionPage(actor.organizationId, { q: query.q || undefined, excludeIds: exclude, take: take + 1 }),
      ids.length > 0
        ? TeamRepository.parentOptionsByIds(actor.organizationId, ids, exclude)
        : Promise.resolve([]),
    ]);
    const items: TeamOptionDto[] = rows.slice(0, take);
    const shown = new Set(items.map((t) => t.id));
    for (const t of chosen) {
      if (shown.has(t.id)) continue;
      shown.add(t.id);
      items.push(t);
    }
    return { items, hasMore: rows.length > take };
  },

  // Nav gate — no capability needed; anyone can manage a team via managerId.
  managesAnyTeam(actor: Actor): Promise<boolean> {
    return TeamRepository.managesAnyTeam(actor.userId, actor.organizationId);
  },

  async getDetail(actor: Actor, teamId: string): Promise<TeamDetailDto> {
    requireCapability(actor, AdminCapability.MANAGE_TEAMS);
    await requireTeam(teamId, actor);
    const detail = await TeamRepository.findDetail(teamId);
    if (!detail) throw new NotFoundError("Team not found.");
    return {
      ...toListItem(detail, {
        names: detail.childTeams.map((c) => c.name),
        count: detail._count.childTeams,
      }),
      managerId: detail.managerId,
      members: detail.memberships.map((m) => ({
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
        avatarUrl: m.user.avatarUrl,
      })),
    };
  },

  async create(actor: Actor, input: CreateTeamInput): Promise<{ id: string }> {
    requireCapability(actor, AdminCapability.MANAGE_TEAMS);
    if (input.managerId) await assertInOrg(input.managerId, actor.organizationId, "manager");
    if (input.parentTeamId) await requireTeam(input.parentTeamId, actor);

    const team = await TeamRepository.create({
      organizationId: actor.organizationId,
      name: input.name,
      managerId: input.managerId ?? null,
      parentTeamId: input.parentTeamId ?? null,
      actorId: actor.userId,
    });
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TEAM_CREATED,
      entityType: "Team",
      entityId: team.id,
      afterData: { name: input.name },
    });
    return team;
  },

  async update(actor: Actor, teamId: string, input: UpdateTeamInput): Promise<{ id: string }> {
    requireCapability(actor, AdminCapability.MANAGE_TEAMS);
    const team = await requireTeam(teamId, actor);

    // The edit form always sends the manager, so only a change is checked:
    // renaming a team whose manager has since been deactivated still works.
    if (input.managerId && input.managerId !== team.managerId) {
      await assertInOrg(input.managerId, actor.organizationId, "manager");
    }
    if (input.parentTeamId) {
      if (input.parentTeamId === teamId) {
        throw new ValidationError("A team can't be its own parent.");
      }
      await requireTeam(input.parentTeamId, actor);
      const rows = await TeamRepository.hierarchyRows(actor.organizationId);
      if (wouldCycle(teamId, input.parentTeamId, rows)) {
        throw new ValidationError("That parent would create a cycle in the team hierarchy.");
      }
    }

    await TeamRepository.update(
      teamId,
      {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.managerId !== undefined ? { managerId: input.managerId } : {}),
        ...(input.parentTeamId !== undefined ? { parentTeamId: input.parentTeamId } : {}),
      },
      actor.userId,
    );
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TEAM_UPDATED,
      entityType: "Team",
      entityId: teamId,
      afterData: { ...input },
    });
    return { id: teamId };
  },

  async remove(actor: Actor, teamId: string): Promise<void> {
    requireCapability(actor, AdminCapability.MANAGE_TEAMS);
    const team = await requireTeam(teamId, actor);
    await TeamRepository.deleteWithReparent(teamId, team.parentTeamId, actor.userId);
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TEAM_DELETED,
      entityType: "Team",
      entityId: teamId,
    });
  },

  async addMember(actor: Actor, teamId: string, userId: string): Promise<void> {
    requireCapability(actor, AdminCapability.MANAGE_TEAMS);
    await requireTeam(teamId, actor);
    await assertInOrg(userId, actor.organizationId, "user");
    await TeamRepository.addMember(teamId, userId, actor.userId);
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TEAM_MEMBER_ADDED,
      entityType: "Team",
      entityId: teamId,
      afterData: { userId },
    });
  },

  async removeMember(actor: Actor, teamId: string, userId: string): Promise<void> {
    requireCapability(actor, AdminCapability.MANAGE_TEAMS);
    await requireTeam(teamId, actor);
    await TeamRepository.removeMember(teamId, userId);
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TEAM_MEMBER_REMOVED,
      entityType: "Team",
      entityId: teamId,
      afterData: { userId },
    });
  },

  /** The team each person is in, for rows that name it (approvals inbox). */
  async teamNamesOf(userIds: string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const rows = await TeamRepository.teamNamesByUserIds(userIds);
    return new Map(rows.map((r) => [r.userId, r.team.name]));
  },

  // The "My Team" view: the actor's reports (managed users excluding themselves)
  // with their team name. `manages` gates the sidebar entry.
  async getMyTeam(actor: Actor): Promise<MyTeamDto> {
    // Asked of the teams, not of the people in them: a manager of a team nobody
    // has joined yet still manages it, and the nav already says so.
    if (!(await this.managesAnyTeam(actor))) return { manages: false, reports: [] };
    // The people-visibility rule decides who is a report (ADR-0096).
    const managed = await PeopleVisibility.reports(actor);
    if (managed.size === 0) return { manages: true, reports: [] };
    const rows = await TeamRepository.reportsByUserIds([...managed]);
    return {
      manages: true,
      reports: rows.map((r) => ({
        userId: r.user.id,
        name: r.user.name,
        email: r.user.email,
        avatarUrl: r.user.avatarUrl,
        teamName: r.team.name,
      })),
    };
  },
};

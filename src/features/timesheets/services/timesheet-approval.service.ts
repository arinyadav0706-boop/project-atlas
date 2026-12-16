import {
  TimesheetRepository,
  type TimesheetRecord,
} from "@/features/timesheets/repositories/timesheet.repository";
import { buildWeek, isAgeLocked, isLocked, periodFor } from "@/features/timesheets/services/timesheet-week";
import { ensureOrgDefaults } from "@/features/timesheets/services/timesheet.service";
import { actionableSlots as actionableFor, coveredProjectIds } from "@/features/timesheets/lib/approvers";
import { toIsoDate, todayIn } from "@/features/timesheets/lib/period";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { NotificationService } from "@/features/notifications/services/notification.service";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type {
  ApprovalOutcome,
  TimesheetApprovalDto,
  TimesheetApprovalQueueDto,
  TimesheetWeekDto,
} from "@/features/timesheets/types/timesheet.types";
import type { ReturnInput } from "@/features/timesheets/validation/timesheet.schemas";

// The approver's and the admin's side of the lifecycle (ADR-0059 §4, §6.3,
// §6.5; 37_timesheets BR-26–BR-34). The approvals inbox screen comes later
// (TS-9); this is its API.

function periodLabel(sheet: TimesheetRecord): string {
  // Fixed tables, not locale data (see lib/rules.ts).
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmt = (d: Date) => `${d.getUTCDate()} ${months[d.getUTCMonth()]}`;
  return `${fmt(sheet.periodStart)} – ${fmt(sheet.periodEnd)}`;
}

async function loadSheet(actor: Actor, timesheetId: string): Promise<TimesheetRecord> {
  const sheet = await TimesheetRepository.findSheetById(timesheetId);
  // F-1 and BR-32: another org's, or simply not yours to see, is a 404.
  if (!sheet || sheet.organizationId !== actor.organizationId) throw new NotFoundError("Timesheet not found.");
  return sheet;
}

async function context(sheet: TimesheetRecord) {
  await ensureOrgDefaults(sheet.organizationId);
  const [settings, policies, policy] = await Promise.all([
    TimesheetRepository.orgSettings(sheet.organizationId),
    TimesheetRepository.policies(sheet.organizationId),
    TimesheetRepository.policyById(sheet.policyId),
  ]);
  const period = periodFor(policies, toIsoDate(sheet.periodStart));
  if (!settings || !period || !policy) throw new NotFoundError("Timesheet not found.");
  // The sheet's own stored period wins over today's policy (BR-2).
  return {
    settings,
    policy,
    period: { policy, start: toIsoDate(sheet.periodStart), end: toIsoDate(sheet.periodEnd) },
  };
}

// The current round's slots this actor can act on now — the shared rule in
// lib/approvers (ADR-0067 §5), fed from the database.
async function actionableSlots(sheet: TimesheetRecord, actor: Actor, mode: "PARALLEL" | "SEQUENTIAL") {
  const round = await TimesheetRepository.approvals(sheet.id, sheet.round);
  const isAdmin = actor.orgRole === "ADMIN";
  const adminIds =
    isAdmin && actor.userId !== sheet.userId
      ? new Set(await TimesheetRepository.orgAdminIds(sheet.organizationId))
      : new Set<string>();
  const mine = actionableFor(round, { actorId: actor.userId, ownerId: sheet.userId, isAdmin, adminIds }, mode);
  return { round, mine };
}

// The queue reads at most this many sheets; Home shows a handful and bulk
// approve takes 50 at a time, so this only bounds a pathological backlog.
const QUEUE_CANDIDATES = 500;
const QUEUE_MAX = 50;

/**
 * ADR-0067 §5: the single decision path behind approve and bulk approve.
 * Checks (in order) that the caller may see the sheet, that it is still in
 * `expectedRound` when one is given, and that they hold an actionable slot;
 * then decides and, if the round is complete, approves — in one transaction.
 * Audit rows and the owner's notification follow only what committed.
 */
async function decideApproval(
  actor: Actor,
  timesheetId: string,
  opts: { comment?: string; expectedRound?: number },
): Promise<{ sheet: TimesheetRecord; outcome: "APPROVED" | "SLOT_APPROVED" }> {
  const sheet = await loadSheet(actor, timesheetId);
  await requireDecider(actor, sheet);
  const { policy } = await context(sheet);
  if (sheet.status !== "SUBMITTED") throw new ConflictError("This timesheet is not waiting for approval.");
  if (opts.expectedRound !== undefined && sheet.round !== opts.expectedRound) {
    throw new ConflictError("This timesheet was resubmitted since you opened it — refresh and try again.");
  }
  const { round, mine } = await actionableSlots(sheet, actor, policy.approvalMode);
  if (mine.length === 0) {
    if (round.some((a) => a.approverId === actor.userId)) {
      throw new ConflictError("You have already decided, or it is not your turn yet.");
    }
    throw new NotFoundError("Timesheet not found.");
  }
  const outcome = await TimesheetRepository.approveSlots({
    timesheetId: sheet.id,
    round: sheet.round,
    version: sheet.version,
    slotIds: mine.map((a) => a.id),
    comment: opts.comment?.trim() || null,
    deciderId: actor.userId,
    lockOnApproval: policy.autoLockOnApproval,
  });
  if (outcome === "CONFLICT") {
    throw new ConflictError("This timesheet changed since you opened it — refresh and try again.");
  }
  await AuditLogService.record({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: "TIMESHEET_APPROVAL_DECIDED",
    entityType: "Timesheet",
    entityId: sheet.id,
    afterData: { round: sheet.round, decision: "APPROVED", slots: mine.map((a) => a.relation) },
  });
  if (outcome === "APPROVED") {
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "TIMESHEET_APPROVED",
      entityType: "Timesheet",
      entityId: sheet.id,
      afterData: { round: sheet.round, locked: policy.autoLockOnApproval },
    });
    await NotificationService.timesheetApproved(actor, {
      timesheetId: sheet.id,
      ownerId: sheet.userId,
      periodLabel: periodLabel(sheet),
    });
  }
  return { sheet, outcome };
}

// BR-32: before anything about the week's state is said, the caller must be
// someone with a reason to see it — an approver of it (any round) or an org
// admin. Everyone else, and the owner acting as an approver, gets a 404.
async function requireDecider(actor: Actor, sheet: TimesheetRecord): Promise<void> {
  if (sheet.userId === actor.userId) throw new NotFoundError("Timesheet not found.");
  if (actor.orgRole === "ADMIN") return;
  if ((await TimesheetRepository.isApproverOf(sheet.id, actor.userId)) === 0) {
    throw new NotFoundError("Timesheet not found.");
  }
}

async function weekForViewer(actor: Actor, sheet: TimesheetRecord): Promise<TimesheetWeekDto> {
  const fresh = (await TimesheetRepository.findSheetById(sheet.id)) ?? sheet;
  const { settings, period } = await context(fresh);
  const isOwner = fresh.userId === actor.userId;
  let visibleProjectIds: Set<string> | null = null;
  if (!isOwner && actor.orgRole !== "ADMIN") {
    // A PROJECT-only approver sees their project's lines only (BR-31).
    const all = await TimesheetRepository.approvals(fresh.id);
    const cover = coveredProjectIds(all, actor.userId);
    if (!cover.wholeWeek) visibleProjectIds = cover.projectIds;
  }
  const week = await buildWeek({
    organizationId: fresh.organizationId,
    viewerId: actor.userId,
    ownerId: fresh.userId,
    isAdmin: actor.orgRole === "ADMIN",
    sheet: fresh,
    period,
    settings,
    visibleProjectIds,
  });
  if (!isOwner && fresh.status === "SUBMITTED") {
    const policy = await TimesheetRepository.policyById(fresh.policyId);
    const { mine } = await actionableSlots(fresh, actor, policy?.approvalMode ?? "PARALLEL");
    week.permissions.canDecide = mine.length > 0;
  }
  return week;
}

export const TimesheetApprovalService = {
  // GET /timesheets/{id}/history — the owner, anyone ever asked to approve it,
  // and org admins (who may need to unlock it). Everyone else: 404.
  async history(actor: Actor, timesheetId: string): Promise<TimesheetApprovalDto[]> {
    const sheet = await loadSheet(actor, timesheetId);
    const allowed =
      sheet.userId === actor.userId ||
      actor.orgRole === "ADMIN" ||
      (await TimesheetRepository.isApproverOf(sheet.id, actor.userId)) > 0;
    if (!allowed) throw new NotFoundError("Timesheet not found.");
    const all = await TimesheetRepository.approvals(sheet.id);
    const ids = [...new Set(all.flatMap((a) => (a.projectId ? [a.projectId] : [])))];
    const names = new Map((ids.length ? await TimesheetRepository.projectNames(ids) : []).map((p) => [p.id, p.name]));
    return all.map((a) => ({
      round: a.round,
      relation: a.relation,
      project: a.projectId ? { id: a.projectId, name: names.get(a.projectId) ?? "" } : null,
      approver: a.approver,
      status: a.status,
      fallbackFrom: a.fallbackFrom,
      decidedAt: a.decidedAt?.toISOString() ?? null,
      comment: a.comment,
    }));
  },

  // The approver's (or an admin's) read of someone's week — the target of the
  // TIMESHEET_* notification links. The owner, anyone ever asked to approve
  // it, and org admins; everyone else gets 404 (BR-32).
  async viewWeek(actor: Actor, timesheetId: string): Promise<{ week: TimesheetWeekDto; ownerName: string }> {
    const sheet = await loadSheet(actor, timesheetId);
    const allowed =
      sheet.userId === actor.userId ||
      actor.orgRole === "ADMIN" ||
      (await TimesheetRepository.isApproverOf(sheet.id, actor.userId)) > 0;
    if (!allowed) throw new NotFoundError("Timesheet not found.");
    const owner = await TimesheetRepository.userName(sheet.userId);
    return { week: await weekForViewer(actor, sheet), ownerName: owner?.name ?? "" };
  },

  // BR-30a: approved when every slot of the current round is approved.
  async approve(actor: Actor, timesheetId: string, comment?: string): Promise<TimesheetWeekDto> {
    const { sheet } = await decideApproval(actor, timesheetId, { comment });
    return weekForViewer(actor, sheet);
  },

  /**
   * GET /timesheets/approvals (ADR-0067 §5, 02_home BR-25): the sheets in
   * which the caller holds a slot they can decide now, newest submission
   * first. Each row carries the minutes the caller may see — a PROJECT-only
   * approver sees their projects' lines only (BR-31), as in weekForViewer.
   */
  async queue(actor: Actor, limit: number): Promise<TimesheetApprovalQueueDto> {
    const take = Math.min(Math.max(1, Math.floor(limit)), QUEUE_MAX);
    const isAdmin = actor.orgRole === "ADMIN";
    const adminIds = isAdmin ? new Set(await TimesheetRepository.orgAdminIds(actor.organizationId)) : new Set<string>();
    const candidates = await TimesheetRepository.queueCandidates({
      organizationId: actor.organizationId,
      ownApproverId: actor.userId,
      standInAdminIds: [...adminIds],
      take: QUEUE_CANDIDATES,
    });
    const actionable = candidates.filter((sheet) => {
      const round = sheet.approvals.filter((a) => a.round === sheet.round);
      const who = { actorId: actor.userId, ownerId: sheet.userId, isAdmin, adminIds };
      return actionableFor(round, who, sheet.policy.approvalMode).length > 0;
    });
    const shown = actionable.slice(0, take);
    const minutes = await TimesheetRepository.minutesBySheetAndProject(shown.map((s) => s.id));
    const items = shown.map((sheet) => {
      const cover = isAdmin ? null : coveredProjectIds(sheet.approvals, actor.userId);
      const visible = minutes
        .filter((m) => m.timesheetId === sheet.id)
        .filter((m) => !cover || cover.wholeWeek || (m.projectId !== null && cover.projectIds.has(m.projectId)))
        .reduce((sum, m) => sum + m.minutes, 0);
      return {
        timesheetId: sheet.id,
        round: sheet.round,
        owner: sheet.user,
        periodStart: toIsoDate(sheet.periodStart),
        periodLabel: periodLabel(sheet),
        visibleMinutes: visible,
        submittedAt: sheet.submittedAt?.toISOString() ?? null,
      };
    });
    return { total: actionable.length, items };
  },

  /**
   * POST /timesheets/approvals/approve (ADR-0067 §5): one decision per item,
   * one after another, each through decideApproval. A failure is reported
   * for its item and never stops the rest; "not found" and "not yours to
   * see" read the same.
   */
  async approveMany(
    actor: Actor,
    items: { timesheetId: string; round: number }[],
  ): Promise<{ results: { timesheetId: string; outcome: ApprovalOutcome }[] }> {
    const results: { timesheetId: string; outcome: ApprovalOutcome }[] = [];
    for (const item of items) {
      try {
        const { outcome } = await decideApproval(actor, item.timesheetId, { expectedRound: item.round });
        results.push({ timesheetId: item.timesheetId, outcome });
      } catch (error) {
        if (error instanceof NotFoundError) results.push({ timesheetId: item.timesheetId, outcome: "NOT_FOUND" });
        else if (error instanceof ConflictError) results.push({ timesheetId: item.timesheetId, outcome: "CONFLICT" });
        else throw error;
      }
    }
    return { results };
  },

  // BR-26: return specific lines with a reason. Ends the round: the other
  // pending slots are skipped, and resubmitting opens a new round.
  async returnLines(actor: Actor, timesheetId: string, input: ReturnInput): Promise<TimesheetWeekDto> {
    const sheet = await loadSheet(actor, timesheetId);
    await requireDecider(actor, sheet);
    const { policy } = await context(sheet);
    if (sheet.status !== "SUBMITTED") throw new ConflictError("This timesheet is not waiting for approval.");
    const { round, mine } = await actionableSlots(sheet, actor, policy.approvalMode);
    if (mine.length === 0) {
      if (round.some((a) => a.approverId === actor.userId)) {
        throw new ConflictError("You have already decided, or it is not your turn yet.");
      }
      throw new NotFoundError("Timesheet not found.");
    }

    // Scope comes from the slots being decided, not from whose name is on them.
    const cover = coveredProjectIds(mine.map((a) => ({ ...a, approverId: actor.userId })), actor.userId);
    const rows = await TimesheetRepository.rows(sheet.id);
    for (const r of input.rows) {
      const row = rows.find((x) => x.id === r.rowId);
      if (!row) throw new ValidationError("One of those lines is not on this timesheet.");
      const pid = row.issue ? row.issue.project.id : row.projectId;
      if (!cover.wholeWeek && (!pid || !cover.projectIds.has(pid))) {
        throw new ForbiddenError("You can only return lines of your own project.");
      }
    }

    await TimesheetRepository.markRowsReturned(input.rows, actor.userId);
    await TimesheetRepository.decide(mine.map((a) => a.id), "RETURNED", input.comment?.trim() || null, actor.userId);
    await TimesheetRepository.skipPending(sheet.id, sheet.round);
    const ok = await TimesheetRepository.updateSheetIfVersion(sheet.id, sheet.version, {
      status: "RETURNED",
      updatedBy: actor.userId,
    });
    if (!ok) throw new ConflictError("This timesheet changed since you opened it — refresh and try again.");

    for (const r of input.rows) {
      await AuditLogService.record({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        action: "TIMESHEET_ROW_RETURNED",
        entityType: "Timesheet",
        entityId: sheet.id,
        afterData: { round: sheet.round, rowId: r.rowId, reason: r.reason },
      });
    }
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "TIMESHEET_RETURNED",
      entityType: "Timesheet",
      entityId: sheet.id,
      afterData: { round: sheet.round, lines: input.rows.length, comment: input.comment ?? null },
    });
    const approver = await TimesheetRepository.userName(actor.userId);
    await NotificationService.timesheetReturned(actor, {
      timesheetId: sheet.id,
      ownerId: sheet.userId,
      approverName: approver?.name ?? "An approver",
      periodLabel: periodLabel(sheet),
      lineCount: input.rows.length,
    });
    return weekForViewer(actor, sheet);
  },

  // BR-34 / ADR-0059 §6.5: an org admin unlocks someone else's locked week.
  async unlock(actor: Actor, timesheetId: string, reason: string): Promise<TimesheetWeekDto> {
    if (actor.orgRole !== "ADMIN") throw new ForbiddenError("Only an organization admin can unlock a week.");
    const sheet = await loadSheet(actor, timesheetId);
    if (sheet.userId === actor.userId) throw new ForbiddenError("You can't unlock your own week.");
    const { policy } = await context(sheet);
    const today = todayIn(policy.timezone);
    if (!isLocked(sheet, policy, today)) throw new ConflictError("This week is not locked.");
    if (!sheet.lockedAt || isAgeLocked(sheet, policy, today)) {
      // Locked by an age rule (lockAfterDays), which an unlock cannot undo
      // without a policy change — say so rather than pretend. A week that a
      // person locked AND the rule now covers stays locked either way (TS-17).
      throw new ConflictError("This week is locked by your organization's lock-after rule, not by a person.");
    }
    const ok = await TimesheetRepository.updateSheetIfVersion(sheet.id, sheet.version, {
      lockedAt: null,
      lockedById: null,
      updatedBy: actor.userId,
    });
    if (!ok) throw new ConflictError("This timesheet changed since you opened it — refresh and try again.");
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "TIMESHEET_UNLOCKED",
      entityType: "Timesheet",
      entityId: sheet.id,
      beforeData: { lockedAt: sheet.lockedAt.toISOString(), status: sheet.status },
      afterData: { reason },
    });
    const admin = await TimesheetRepository.userName(actor.userId);
    await NotificationService.timesheetUnlocked(actor, {
      timesheetId: sheet.id,
      ownerId: sheet.userId,
      adminName: admin?.name ?? "An admin",
      periodLabel: periodLabel(sheet),
      reason,
    });
    return weekForViewer(actor, sheet);
  },
};

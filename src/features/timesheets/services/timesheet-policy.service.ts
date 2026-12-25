import type { Actor } from "@/shared/types/actor";
import { ConflictError, NotFoundError } from "@/shared/lib/errors";
import { AdminCapability, requireCapability } from "@/features/admin/authz/capabilities";
import { AuditAction } from "@/features/admin/audit/audit-actions";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { fromIsoDate, toIsoDate, todayIn, type IsoDate } from "@/features/timesheets/lib/period";
import {
  diffPolicies,
  historyState,
  inForce,
  nextEffectiveFrom,
  scheduled as scheduledOf,
} from "@/features/timesheets/lib/policy-change";
import {
  TimesheetAdminRepository,
  type PolicyRow,
  type PolicyWrite,
} from "@/features/timesheets/repositories/timesheet-admin.repository";
import { loadContext } from "@/features/timesheets/services/timesheet.service";
import { periodFor } from "@/features/timesheets/services/timesheet-week";
import type {
  PolicyHistoryPageDto,
  PolicyRowDto,
  PolicyValuesDto,
  TimesheetPolicyViewDto,
} from "@/features/timesheets/types/timesheet-admin.types";
import type { PolicyChangeInput, PolicyHistoryQuery } from "@/features/timesheets/validation/timesheet-admin.schemas";

// The effective-dated timesheet policy (39 BR-18..BR-25, ADR-0084 §5–§6). A
// change never edits the row in force: it is one scheduled row from the next
// period start, which may be replaced or cancelled until a committed week
// depends on it.

type Dated = PolicyRow & { iso: IsoDate };

function dated(rows: PolicyRow[]): Dated[] {
  return rows.map((r) => ({ ...r, iso: toIsoDate(r.effectiveFrom) }));
}

function values(r: PolicyRow): PolicyValuesDto {
  return {
    timezone: r.timezone,
    weekStartDay: r.weekStartDay,
    dueWeekday: r.dueWeekday,
    dueTime: r.dueTime,
    autoLockOnApproval: r.autoLockOnApproval,
    lockAfterDays: r.lockAfterDays,
    overtimeDailyMinutes: r.overtimeDailyMinutes,
    notesRequired: r.notesRequired,
    defaultBillable: r.defaultBillable,
    employeesMayOverrideBillable: r.employeesMayOverrideBillable,
    approverRelations: r.approverRelations,
    approvalMode: r.approvalMode,
  };
}

function toWrite(input: PolicyChangeInput, carry: PolicyRow): PolicyWrite {
  return {
    ...input,
    // A single relation has no order to set (BR-20).
    approvalMode: input.approverRelations.length > 1 ? input.approvalMode : "PARALLEL",
    // Not editable: nothing sends reminders yet (BR-21, TS-8).
    reminderHoursBeforeDue: carry.reminderHoursBeforeDue,
  };
}

async function namesOf(rows: PolicyRow[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.flatMap((r) => [r.updatedBy ?? r.createdBy].filter((x): x is string => Boolean(x))))];
  const users = await TimesheetAdminRepository.userNames(ids);
  return new Map(users.map((u) => [u.id, u.name]));
}

function toRowDto(r: PolicyRow, names: Map<string, string>): PolicyRowDto {
  const by = r.updatedBy ?? r.createdBy;
  return {
    id: r.id,
    effectiveFrom: toIsoDate(r.effectiveFrom),
    savedBy: by ? (names.get(by) ?? null) : null,
    savedAt: r.updatedAt.toISOString(),
    ...values(r),
  };
}

// "Today" follows the clock of the policy in force (37 BR-2).
function situate(live: Dated[]): { today: IsoDate; current: Dated; next: Dated | null } {
  const utc = todayIn("UTC");
  const roughly = inForce(live.map((p) => ({ ...p, effectiveFrom: p.iso })), utc) ?? live[0];
  if (!roughly) throw new NotFoundError("No timesheet policy exists.");
  const today = todayIn(roughly.timezone);
  const byIso = live.map((p) => ({ ...p, effectiveFrom: p.iso }));
  const current = inForce(byIso, today) ?? byIso[0]!;
  const next = scheduledOf(byIso, today);
  const find = (id: string) => live.find((p) => p.id === id)!;
  return { today, current: find(current.id), next: next ? find(next.id) : null };
}

async function liveState(organizationId: string) {
  await loadContext(organizationId);
  const live = dated(await TimesheetAdminRepository.livePolicies(organizationId));
  return { live, ...situate(live) };
}

// BR-24: DRAFT weeks opened early follow the policy that will govern them.
async function rebindEarlyWeeks(organizationId: string, from: IsoDate): Promise<void> {
  const live = await TimesheetAdminRepository.livePolicies(organizationId);
  const sheets = await TimesheetAdminRepository.draftWeeksFrom(organizationId, fromIsoDate(from));
  for (const sheet of sheets) {
    const period = periodFor(live, toIsoDate(sheet.periodStart));
    if (!period) continue;
    if (period.policy.id === sheet.policyId && period.start === toIsoDate(sheet.periodStart)) continue;
    try {
      await TimesheetAdminRepository.rebindWeek(sheet.id, {
        policyId: period.policy.id,
        periodStart: fromIsoDate(period.start),
        periodEnd: fromIsoDate(period.end),
      });
    } catch {
      // Another week of the same person already starts there; leaving this
      // empty draft on its old dates is harmless (it can hold no hours).
    }
  }
}

export const TimesheetPolicyService = {
  async view(actor: Actor): Promise<TimesheetPolicyViewDto> {
    requireCapability(actor, AdminCapability.MANAGE_TIMESHEETS);
    const ctx = await loadContext(actor.organizationId);
    const live = dated(await TimesheetAdminRepository.livePolicies(actor.organizationId));
    const { today, current, next } = situate(live);
    const [names, counts] = await Promise.all([
      namesOf(next ? [current, next] : [current]),
      TimesheetAdminRepository.approverCounts(actor.organizationId),
    ]);
    const working = ctx.settings.workingMinutesPerDay;
    return {
      current: toRowDto(current, names),
      scheduled: next
        ? { ...toRowDto(next, names), changes: diffPolicies(values(current), values(next), working) }
        : null,
      nextEffectiveFrom: next?.iso ?? nextEffectiveFrom({ effectiveFrom: current.iso, weekStartDay: current.weekStartDay }, today),
      workingMinutesPerDay: working,
      counts,
    };
  },

  // PUT /admin/timesheets/policy/scheduled: create or replace (BR-19).
  async schedule(actor: Actor, input: PolicyChangeInput): Promise<TimesheetPolicyViewDto> {
    requireCapability(actor, AdminCapability.MANAGE_TIMESHEETS);
    const { today, current, next } = await liveState(actor.organizationId);
    let effective: IsoDate;
    if (next) {
      if ((await TimesheetAdminRepository.committedWeeksOn(next.id)) > 0) {
        throw new ConflictError("A submitted week already uses the scheduled change, so it can't be edited.");
      }
      effective = next.iso;
      const row = await TimesheetAdminRepository.replacePolicy(next.id, toWrite(input, current), actor.userId);
      await AuditLogService.record({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        action: AuditAction.TIMESHEET_POLICY_UPDATED,
        entityType: "TimesheetPolicy",
        entityId: row.id,
        beforeData: { effectiveFrom: next.iso, ...values(next) },
        afterData: { effectiveFrom: effective, ...values(row) },
      });
    } else {
      effective = nextEffectiveFrom({ effectiveFrom: current.iso, weekStartDay: current.weekStartDay }, today);
      const row = await TimesheetAdminRepository.createPolicy({
        organizationId: actor.organizationId,
        effectiveFrom: fromIsoDate(effective),
        values: toWrite(input, current),
        actorId: actor.userId,
      });
      await AuditLogService.record({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        action: AuditAction.TIMESHEET_POLICY_CREATED,
        entityType: "TimesheetPolicy",
        entityId: row.id,
        beforeData: { ...values(current) },
        afterData: { effectiveFrom: effective, ...values(row) },
      });
    }
    await rebindEarlyWeeks(actor.organizationId, effective);
    return this.view(actor);
  },

  // DELETE /admin/timesheets/policy/scheduled (BR-19).
  async cancel(actor: Actor): Promise<TimesheetPolicyViewDto> {
    requireCapability(actor, AdminCapability.MANAGE_TIMESHEETS);
    const { next } = await liveState(actor.organizationId);
    if (!next) throw new NotFoundError("There is no scheduled change.");
    if ((await TimesheetAdminRepository.committedWeeksOn(next.id)) > 0) {
      throw new ConflictError("A submitted week already uses the scheduled change, so it can't be cancelled.");
    }
    await TimesheetAdminRepository.cancelPolicy(next.id, actor.userId);
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TIMESHEET_POLICY_CANCELLED,
      entityType: "TimesheetPolicy",
      entityId: next.id,
      beforeData: { effectiveFrom: next.iso, ...values(next) },
    });
    await rebindEarlyWeeks(actor.organizationId, next.iso);
    return this.view(actor);
  },

  async history(actor: Actor, query: PolicyHistoryQuery): Promise<PolicyHistoryPageDto> {
    requireCapability(actor, AdminCapability.MANAGE_TIMESHEETS);
    const ctx = await loadContext(actor.organizationId);
    const live = dated(await TimesheetAdminRepository.livePolicies(actor.organizationId));
    const { today, current } = situate(live);
    let after: { effectiveFrom: Date; id: string } | undefined;
    if (query.cursor) {
      const [iso, id] = query.cursor.split("_");
      if (iso && id && /^\d{4}-\d{2}-\d{2}$/.test(iso)) after = { effectiveFrom: fromIsoDate(iso), id };
    }
    const [rows, total] = await TimesheetAdminRepository.history(actor.organizationId, after, query.limit);
    const page = rows.slice(0, query.limit);
    const names = await namesOf(page);
    const working = ctx.settings.workingMinutesPerDay;
    const items = [];
    for (const [i, row] of page.entries()) {
      // The live row before this one: in the page when it can be, else one read.
      const prev =
        page.slice(i + 1).find((r) => !r.deletedAt && r.effectiveFrom < row.effectiveFrom) ??
        (await TimesheetAdminRepository.previousLive(actor.organizationId, row.effectiveFrom));
      items.push({
        id: row.id,
        effectiveFrom: toIsoDate(row.effectiveFrom),
        state: historyState(
          { id: row.id, effectiveFrom: toIsoDate(row.effectiveFrom), cancelled: row.deletedAt !== null },
          { id: current.id, effectiveFrom: current.iso },
          today,
        ),
        savedBy: toRowDto(row, names).savedBy,
        savedAt: row.updatedAt.toISOString(),
        changes: prev ? diffPolicies(values(prev), values(row), working) : [],
      });
    }
    const last = page.at(-1);
    return {
      items,
      nextCursor: rows.length > query.limit && last ? `${toIsoDate(last.effectiveFrom)}_${last.id}` : null,
      total,
    };
  },
};

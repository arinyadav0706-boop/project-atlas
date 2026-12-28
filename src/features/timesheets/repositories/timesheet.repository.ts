import { Prisma, type ApproverRelation } from "@prisma/client";
import { insensitiveContains } from "@/shared/lib/insensitive-equals";
import { prisma } from "@/shared/lib/db";
import { utc } from "@/shared/lib/sql-time.repository";

// Data access for module 37 (ADR-0059). Prisma lives only here (Feature
// Architecture §4); RBAC, state rules and audit are the service's job.
// Multi-step writes that must not half-happen are one transaction each.

const DEFAULT_POLICY_EFFECTIVE_FROM = new Date("2000-01-03T00:00:00.000Z"); // a Monday

export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

const rowSelect = {
  id: true,
  timesheetId: true,
  position: true,
  issueId: true,
  activityId: true,
  projectId: true,
  clientId: true,
  billableOverride: true,
  pinnedRowId: true,
  returnedAt: true,
  returnedReason: true,
  version: true,
  issue: {
    select: {
      id: true,
      key: true,
      title: true,
      defaultBillable: true,
      project: {
        select: {
          id: true,
          name: true,
          status: true,
          defaultBillable: true,
          client: { select: { defaultBillable: true } },
        },
      },
    },
  },
  activity: {
    select: {
      id: true,
      name: true,
      billable: true,
      requiresProject: true,
      requiresClient: true,
      notesRequired: true,
      category: { select: { name: true } },
    },
  },
  project: {
    select: { id: true, name: true, defaultBillable: true, client: { select: { defaultBillable: true } } },
  },
  client: { select: { id: true, name: true, defaultBillable: true } },
} as const;

export type TimesheetRowRecord = Prisma.TimesheetRowGetPayload<{ select: typeof rowSelect }>;

export const sheetSelect = {
  id: true,
  organizationId: true,
  userId: true,
  periodStart: true,
  periodEnd: true,
  policyId: true,
  status: true,
  round: true,
  submittedAt: true,
  submittedLate: true,
  approvedAt: true,
  autoApproved: true,
  lockedAt: true,
  expectedMinutesAtSubmit: true,
  version: true,
} as const;

export type TimesheetRecord = Prisma.TimesheetGetPayload<{ select: typeof sheetSelect }>;

const logSelect = {
  id: true,
  timesheetRowId: true,
  workDate: true,
  minutes: true,
  note: true,
  billable: true,
  version: true,
} as const;

export type CellLogRecord = Prisma.WorkLogGetPayload<{ select: typeof logSelect }>;

const policySelect = {
  id: true,
  effectiveFrom: true,
  timezone: true,
  weekStartDay: true,
  dueWeekday: true,
  dueTime: true,
  autoLockOnApproval: true,
  lockAfterDays: true,
  overtimeDailyMinutes: true,
  notesRequired: true,
  employeesMayOverrideBillable: true,
  defaultBillable: true,
  approverRelations: true,
  approvalMode: true,
} as const;

export type PolicyRecord = Prisma.TimesheetPolicyGetPayload<{ select: typeof policySelect }>;

// The fields a row and its logs share (ADR-0059 §3.2).
export interface WorkItem {
  issueId: string | null;
  activityId: string | null;
  projectId: string | null;
  clientId: string | null;
}

type TeamPeopleFilter = {
  organizationId: string;
  userIds: string[] | null;
  excludeUserId: string;
  noTeam: boolean;
  q?: string;
  periodStart: Date;
  status: "all" | "not_submitted" | "waiting" | "returned" | "approved";
};

function teamPeopleWhere(input: TeamPeopleFilter): Prisma.UserWhereInput {
  const sheet = { periodStart: input.periodStart, deletedAt: null };
  const statusWhere: Prisma.UserWhereInput =
    input.status === "not_submitted"
      ? { OR: [{ timesheets: { none: sheet } }, { timesheets: { some: { ...sheet, status: "DRAFT" } } }] }
      : input.status === "waiting"
        ? { timesheets: { some: { ...sheet, status: "SUBMITTED" } } }
        : input.status === "returned"
          ? { timesheets: { some: { ...sheet, status: "RETURNED" } } }
          : input.status === "approved"
            ? { timesheets: { some: { ...sheet, status: "APPROVED" } } }
            : {};
  return {
    AND: [
      {
        organizationId: input.organizationId,
        isActive: true,
        deletedAt: null,
        id: { not: input.excludeUserId, ...(input.userIds ? { in: input.userIds } : {}) },
        ...(input.noTeam ? { teamMemberships: { none: {} } } : {}),
        ...(input.q ? { name: insensitiveContains(input.q) } : {}),
      },
      statusWhere,
    ],
  };
}

// Pins whose activity (and its category) is still live; issue pins always are.
const LIVE_ACTIVITY_PIN: Prisma.PinnedTimesheetRowWhereInput = {
  OR: [{ activityId: null }, { activity: { archivedAt: null, category: { archivedAt: null } } }],
};

export const TimesheetRepository = {
  // ── Organization settings and policy ──────────────────────────────────────

  orgSettings(organizationId: string) {
    return prisma.organization.findUnique({
      where: { id: organizationId },
      select: { workingMinutesPerDay: true, workingDaysPerWeek: true, hrConnectedAt: true },
    });
  },

  policies(organizationId: string): Promise<PolicyRecord[]> {
    return prisma.timesheetPolicy.findMany({
      // A cancelled scheduled change never governs a week (ADR-0084 §6).
      where: { organizationId, deletedAt: null },
      select: policySelect,
      orderBy: { effectiveFrom: "asc" },
    });
  },

  policyById(id: string) {
    return prisma.timesheetPolicy.findUnique({ where: { id }, select: policySelect });
  },

  // Idempotent: the unique (organizationId, effectiveFrom) makes a concurrent
  // second call a no-op.
  async ensureDefaultPolicy(organizationId: string, timezone: string): Promise<void> {
    await prisma.timesheetPolicy.createMany({
      data: [{ organizationId, effectiveFrom: DEFAULT_POLICY_EFFECTIVE_FROM, timezone }],
      skipDuplicates: true,
    });
  },

  // ── Timesheets ────────────────────────────────────────────────────────────

  findSheet(userId: string, periodStart: Date): Promise<TimesheetRecord | null> {
    return prisma.timesheet.findUnique({
      where: { userId_periodStart: { userId, periodStart } },
      select: sheetSelect,
    });
  },

  findSheetById(id: string): Promise<TimesheetRecord | null> {
    return prisma.timesheet.findFirst({ where: { id, deletedAt: null }, select: sheetSelect });
  },

  // Creates the week and instantiates the owner's pinned rows into it, in one
  // transaction. A concurrent creator loses on the unique key; the caller
  // re-reads (isUniqueViolation).
  createSheetWithPinnedRows(input: {
    organizationId: string;
    userId: string;
    periodStart: Date;
    periodEnd: Date;
    policyId: string;
  }): Promise<TimesheetRecord> {
    return prisma.$transaction(async (tx) => {
      const sheet = await tx.timesheet.create({
        data: { ...input, createdBy: input.userId },
        select: sheetSelect,
      });
      const pins = await tx.pinnedTimesheetRow.findMany({
        // An archived activity's pin is not added to new weeks (39 BR-7).
        where: { userId: input.userId, deletedAt: null, ...LIVE_ACTIVITY_PIN },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        select: { id: true, issueId: true, activityId: true, projectId: true, clientId: true },
      });
      if (pins.length > 0) {
        await tx.timesheetRow.createMany({
          data: pins.map((p, index) => ({
            timesheetId: sheet.id,
            position: index,
            issueId: p.issueId,
            activityId: p.activityId,
            projectId: p.projectId,
            clientId: p.clientId,
            pinnedRowId: p.id,
            createdBy: input.userId,
          })),
        });
      }
      return sheet;
    });
  },

  // Version-checked lifecycle write (ADR-0011). Returns false on a lost race.
  async updateSheetIfVersion(
    id: string,
    expectedVersion: number,
    data: Prisma.TimesheetUncheckedUpdateManyInput,
  ): Promise<boolean> {
    const result = await prisma.timesheet.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { ...data, version: { increment: 1 } },
    });
    return result.count === 1;
  },

  lastUnlock(timesheetId: string) {
    return prisma.auditLog.findFirst({
      where: { entityType: "Timesheet", entityId: timesheetId, action: "TIMESHEET_UNLOCKED" },
      orderBy: { createdAt: "desc" },
      select: { actorId: true, createdAt: true, afterData: true },
    });
  },

  // ── Rows ──────────────────────────────────────────────────────────────────

  rows(timesheetId: string): Promise<TimesheetRowRecord[]> {
    return prisma.timesheetRow.findMany({
      where: { timesheetId, deletedAt: null },
      select: rowSelect,
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
  },

  findRow(id: string): Promise<TimesheetRowRecord | null> {
    return prisma.timesheetRow.findFirst({ where: { id, deletedAt: null }, select: rowSelect });
  },

  // First plain row for an issue (no tags), used when the issue page logs time.
  firstIssueRow(timesheetId: string, issueId: string) {
    return prisma.timesheetRow.findFirst({
      where: { timesheetId, issueId, deletedAt: null },
      orderBy: { position: "asc" },
      select: rowSelect,
    });
  },

  async appendRow(input: WorkItem & { timesheetId: string; actorId: string; pinnedRowId?: string | null }) {
    const last = await prisma.timesheetRow.findFirst({
      where: { timesheetId: input.timesheetId, deletedAt: null },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    return prisma.timesheetRow.create({
      data: {
        timesheetId: input.timesheetId,
        position: (last?.position ?? -1) + 1,
        issueId: input.issueId,
        activityId: input.activityId,
        projectId: input.projectId,
        clientId: input.clientId,
        pinnedRowId: input.pinnedRowId ?? null,
        createdBy: input.actorId,
      },
      select: rowSelect,
    });
  },

  // Inserts a copy directly below `source`, shifting the rows beneath it.
  insertBelow(source: { id: string; timesheetId: string; position: number } & WorkItem, actorId: string) {
    return prisma.$transaction(async (tx) => {
      await tx.timesheetRow.updateMany({
        where: { timesheetId: source.timesheetId, deletedAt: null, position: { gt: source.position } },
        data: { position: { increment: 1 } },
      });
      return tx.timesheetRow.create({
        data: {
          timesheetId: source.timesheetId,
          position: source.position + 1,
          issueId: source.issueId,
          activityId: source.activityId,
          projectId: source.projectId,
          clientId: source.clientId,
          createdBy: actorId,
        },
        select: rowSelect,
      });
    });
  },

  // Rewrites a row's work item and billable override, and carries the change
  // onto its live logs in the same transaction so row and logs never disagree.
  updateRowWithLogs(
    id: string,
    expectedVersion: number,
    data: WorkItem & { billableOverride: boolean | null },
    logBillable: boolean,
    actorId: string,
  ): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const result = await tx.timesheetRow.updateMany({
        where: { id, version: expectedVersion, deletedAt: null },
        data: { ...data, version: { increment: 1 }, updatedBy: actorId },
      });
      if (result.count === 0) return false;
      await tx.workLog.updateMany({
        where: { timesheetRowId: id, deletedAt: null },
        data: {
          issueId: data.issueId,
          activityId: data.activityId,
          projectId: data.projectId,
          clientId: data.clientId,
          billable: logBillable,
          billableOverridden: data.billableOverride !== null,
          version: { increment: 1 },
          updatedBy: actorId,
        },
      });
      return true;
    });
  },

  softDeleteRowAndLogs(id: string, actorId: string) {
    const now = new Date();
    return prisma.$transaction([
      prisma.workLog.updateMany({
        where: { timesheetRowId: id, deletedAt: null },
        data: { deletedAt: now, updatedBy: actorId, version: { increment: 1 } },
      }),
      prisma.timesheetRow.update({
        where: { id },
        data: { deletedAt: now, updatedBy: actorId, version: { increment: 1 } },
      }),
    ]);
  },

  // Dense renumbering in the given order — positions never drift or tie.
  setRowOrder(orderedIds: string[], actorId: string) {
    return prisma.$transaction(
      orderedIds.map((id, index) =>
        prisma.timesheetRow.update({ where: { id }, data: { position: index, updatedBy: actorId } }),
      ),
    );
  },

  setRowPin(id: string, pinnedRowId: string | null, actorId: string) {
    return prisma.timesheetRow.update({ where: { id }, data: { pinnedRowId, updatedBy: actorId } });
  },

  markRowsReturned(rows: { rowId: string; reason: string }[], actorId: string) {
    const now = new Date();
    return prisma.$transaction(
      rows.map((r) =>
        prisma.timesheetRow.update({
          where: { id: r.rowId },
          data: { returnedAt: now, returnedById: actorId, returnedReason: r.reason, updatedBy: actorId },
        }),
      ),
    );
  },

  // ── Logs (cells) ──────────────────────────────────────────────────────────

  logs(timesheetId: string): Promise<CellLogRecord[]> {
    return prisma.workLog.findMany({
      where: { timesheetId, deletedAt: null },
      select: logSelect,
      orderBy: [{ workDate: "asc" }, { createdAt: "asc" }],
    });
  },

  cellLogs(timesheetRowId: string, workDate: Date): Promise<CellLogRecord[]> {
    return prisma.workLog.findMany({
      where: { timesheetRowId, workDate, deletedAt: null },
      select: logSelect,
    });
  },

  createLog(input: WorkItem & {
    organizationId: string;
    userId: string;
    timesheetId: string;
    timesheetRowId: string;
    workDate: Date;
    minutes: number;
    note: string | null;
    billable: boolean;
    billableOverridden: boolean;
  }): Promise<CellLogRecord> {
    return prisma.workLog.create({
      data: { ...input, createdBy: input.userId },
      select: logSelect,
    });
  },

  async updateLogIfVersion(
    id: string,
    expectedVersion: number,
    data: { minutes: number; note: string | null },
    actorId: string,
  ): Promise<CellLogRecord | null> {
    const result = await prisma.workLog.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { ...data, version: { increment: 1 }, updatedBy: actorId },
    });
    if (result.count === 0) return null;
    return prisma.workLog.findUnique({ where: { id }, select: logSelect });
  },

  async softDeleteLogIfVersion(id: string, expectedVersion: number, actorId: string): Promise<boolean> {
    const result = await prisma.workLog.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count === 1;
  },

  // ── Availability (HR-synced; module 37 BR-13) ─────────────────────────────

  holidays(organizationId: string, from: Date, to: Date) {
    return prisma.holiday.findMany({
      where: { organizationId, deletedAt: null, date: { gte: from, lte: to } },
      select: { date: true, name: true },
    });
  },

  approvedLeave(userId: string, from: Date, to: Date) {
    return prisma.employeeLeave.findMany({
      where: { userId, deletedAt: null, status: "APPROVED", date: { gte: from, lte: to } },
      select: { date: true, minutes: true, type: true },
    });
  },

  // Home's Team timesheets (02_home BR-24): the same two reads, for many people at once.
  approvedLeaveForUsers(userIds: string[], from: Date, to: Date) {
    return prisma.employeeLeave.findMany({
      where: { userId: { in: userIds }, deletedAt: null, status: "APPROVED", date: { gte: from, lte: to } },
      select: { userId: true, date: true, minutes: true, type: true },
    });
  },

  async loggedMinutesByUser(organizationId: string, userIds: string[], from: Date, to: Date) {
    const rows = await prisma.workLog.groupBy({
      by: ["userId"],
      where: { organizationId, userId: { in: userIds }, deletedAt: null, workDate: { gte: from, lte: to } },
      _sum: { minutes: true },
    });
    return new Map(rows.map((r) => [r.userId, r._sum.minutes ?? 0]));
  },

  // ── Pinned rows ───────────────────────────────────────────────────────────

  pinnedRows(userId: string) {
    return prisma.pinnedTimesheetRow.findMany({
      where: { userId, deletedAt: null },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        position: true,
        issueId: true,
        activityId: true,
        projectId: true,
        clientId: true,
        issue: {
          select: {
            key: true,
            title: true,
            defaultBillable: true,
            project: {
              select: { id: true, name: true, defaultBillable: true, client: { select: { defaultBillable: true } } },
            },
          },
        },
        activity: {
          select: {
            name: true,
            billable: true,
            requiresProject: true,
            requiresClient: true,
            archivedAt: true,
            category: { select: { name: true, archivedAt: true } },
          },
        },
        project: { select: { name: true, defaultBillable: true, client: { select: { defaultBillable: true } } } },
        client: { select: { name: true, defaultBillable: true } },
      },
    });
  },

  findPinnedRow(id: string) {
    return prisma.pinnedTimesheetRow.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, userId: true, organizationId: true, position: true },
    });
  },

  async createPinnedRow(input: WorkItem & { organizationId: string; userId: string }) {
    const last = await prisma.pinnedTimesheetRow.findFirst({
      where: { userId: input.userId, deletedAt: null },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    return prisma.pinnedTimesheetRow.create({
      data: { ...input, position: (last?.position ?? -1) + 1, createdBy: input.userId },
      select: { id: true },
    });
  },

  // Moves a pinned row to `position` and renumbers the rest densely.
  async reorderPinnedRow(userId: string, id: string, position: number, actorId: string) {
    const all = await prisma.pinnedTimesheetRow.findMany({
      where: { userId, deletedAt: null },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    const ids = all.map((r) => r.id).filter((x) => x !== id);
    ids.splice(Math.min(position, ids.length), 0, id);
    await prisma.$transaction(
      ids.map((rowId, index) =>
        prisma.pinnedTimesheetRow.update({ where: { id: rowId }, data: { position: index, updatedBy: actorId } }),
      ),
    );
  },

  // Unpinning keeps every week's existing row (BR-19); it only stops future
  // weeks from receiving it.
  softDeletePinnedRow(id: string, actorId: string) {
    return prisma.pinnedTimesheetRow.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: actorId },
    });
  },

  // ── Approvals ─────────────────────────────────────────────────────────────

  approvals(timesheetId: string, round?: number) {
    return prisma.timesheetApproval.findMany({
      where: { timesheetId, ...(round === undefined ? {} : { round }) },
      orderBy: [{ round: "asc" }, { sequence: "asc" }],
      select: {
        id: true,
        round: true,
        relation: true,
        projectId: true,
        approverId: true,
        fallbackFrom: true,
        sequence: true,
        status: true,
        decidedAt: true,
        comment: true,
        approver: { select: { id: true, name: true, avatarUrl: true } },
      },
    });
  },

  isApproverOf(timesheetId: string, userId: string) {
    return prisma.timesheetApproval.count({ where: { timesheetId, approverId: userId } });
  },

  /** Whether this person has ever been asked to approve a week in the org (38 BR-21). */
  async hasApprovalSlot(organizationId: string, userId: string): Promise<boolean> {
    const slot = await prisma.timesheetApproval.findFirst({
      where: { approverId: userId, timesheet: { organizationId } },
      select: { id: true },
    });
    return slot !== null;
  },

  // Recall (37 BR-25a): back to DRAFT and the round's undecided slots
  // skipped, in one transaction, only while still SUBMITTED and unlocked and
  // at the version the owner saw. Decided slots stay as history; the next
  // submit opens a new round. The frozen expected time thaws with it.
  // Returns the slots it skipped (whose holders are told, ADR-0086), or null
  // when the week had moved on.
  recall(input: {
    timesheetId: string;
    expectedVersion: number;
    round: number;
    actorId: string;
  }): Promise<{ approverId: string; fallbackFrom: ApproverRelation | null }[] | null> {
    return prisma.$transaction(async (tx) => {
      const result = await tx.timesheet.updateMany({
        where: {
          id: input.timesheetId,
          version: input.expectedVersion,
          status: "SUBMITTED",
          lockedAt: null,
          deletedAt: null,
        },
        data: {
          status: "DRAFT",
          expectedMinutesAtSubmit: null,
          version: { increment: 1 },
          updatedBy: input.actorId,
        },
      });
      if (result.count === 0) return null;
      // RETURNING, not a read then a write: a slot approved concurrently (a
      // non-final approval moves no version) must not be named as skipped.
      return tx.$queryRaw<{ approverId: string; fallbackFrom: ApproverRelation | null }[]>`
        UPDATE "timesheet_approvals"
        SET "status" = 'SKIPPED', "decidedAt" = ${utc(new Date())}
        WHERE "timesheetId" = ${input.timesheetId} AND "round" = ${input.round} AND "status" = 'PENDING'
        RETURNING "approverId", "fallbackFrom"`;
    });
  },

  // Submit: the lifecycle write, cleared returns and the new round's slots in
  // one transaction, guarded by the sheet version.
  submit(input: {
    timesheetId: string;
    expectedVersion: number;
    round: number;
    submittedLate: boolean;
    expectedMinutes: number;
    actorId: string;
    slots: {
      relation: ApproverRelation;
      projectId: string | null;
      approverId: string;
      fallbackFrom: ApproverRelation | null;
      sequence: number;
    }[];
    autoApprove: { lock: boolean } | null;
  }): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const now = new Date();
      const result = await tx.timesheet.updateMany({
        where: { id: input.timesheetId, version: input.expectedVersion, deletedAt: null },
        data: {
          status: input.autoApprove ? "APPROVED" : "SUBMITTED",
          round: input.round,
          submittedAt: now,
          submittedLate: input.submittedLate,
          expectedMinutesAtSubmit: input.expectedMinutes,
          approvedAt: input.autoApprove ? now : null,
          autoApproved: Boolean(input.autoApprove),
          lockedAt: input.autoApprove?.lock ? now : null,
          version: { increment: 1 },
          updatedBy: input.actorId,
        },
      });
      if (result.count === 0) return false;
      await tx.timesheetRow.updateMany({
        where: { timesheetId: input.timesheetId, returnedAt: { not: null } },
        data: { returnedAt: null, returnedById: null, returnedReason: null },
      });
      if (input.slots.length > 0) {
        await tx.timesheetApproval.createMany({
          data: input.slots.map((s) => ({
            ...s,
            timesheetId: input.timesheetId,
            round: input.round,
            createdBy: input.actorId,
          })),
        });
      }
      return true;
    });
  },

  // Records who actually decided: an admin may act on another admin's
  // stand-in slot, and the history must name them (ADR-0059 §6.3).
  decide(ids: string[], status: "APPROVED" | "RETURNED", comment: string | null, deciderId: string) {
    return prisma.timesheetApproval.updateMany({
      where: { id: { in: ids }, status: "PENDING" },
      data: { status, decidedAt: new Date(), comment, approverId: deciderId },
    });
  },

  /**
   * ADR-0067 §5: decide `slotIds` and, when that completes the round, approve
   * the sheet — all or nothing. The slots must still be PENDING and the sheet
   * still SUBMITTED in `round` at `version`; otherwise nothing is written and
   * the caller hears CONFLICT. (Before this, a version conflict after the
   * slot write left a week half-decided.)
   */
  async approveSlots(input: {
    timesheetId: string;
    round: number;
    version: number;
    slotIds: string[];
    comment: string | null;
    deciderId: string;
    lockOnApproval: boolean;
  }): Promise<"CONFLICT" | "SLOT_APPROVED" | "APPROVED"> {
    const conflict = new Error("timesheet-approval-conflict");
    try {
      return await prisma.$transaction(async (tx) => {
        const now = new Date();
        const decided = await tx.timesheetApproval.updateMany({
          where: { id: { in: input.slotIds }, timesheetId: input.timesheetId, round: input.round, status: "PENDING" },
          data: { status: "APPROVED", decidedAt: now, comment: input.comment, approverId: input.deciderId },
        });
        if (decided.count !== input.slotIds.length) throw conflict;
        const open = await tx.timesheetApproval.count({
          where: { timesheetId: input.timesheetId, round: input.round, status: { in: ["PENDING", "RETURNED"] } },
        });
        if (open > 0) {
          // Still waiting on others: the sheet must not have moved meanwhile.
          const still = await tx.timesheet.count({
            where: { id: input.timesheetId, round: input.round, status: "SUBMITTED", deletedAt: null },
          });
          if (still !== 1) throw conflict;
          return "SLOT_APPROVED" as const;
        }
        const sheet = await tx.timesheet.updateMany({
          where: {
            id: input.timesheetId,
            version: input.version,
            round: input.round,
            status: "SUBMITTED",
            deletedAt: null,
          },
          data: {
            status: "APPROVED",
            approvedAt: now,
            lockedAt: input.lockOnApproval ? now : null,
            updatedBy: input.deciderId,
            version: { increment: 1 },
          },
        });
        if (sheet.count !== 1) throw conflict;
        return "APPROVED" as const;
      });
    } catch (error) {
      if (error === conflict) return "CONFLICT";
      throw error;
    }
  },

  // ── The approvals queue (ADR-0067 §5): two reads, never one per sheet ──────

  /** Sheets with a PENDING slot held by `approverIds`, still SUBMITTED. */
  async queueCandidates(input: {
    organizationId: string;
    ownApproverId: string;
    standInAdminIds: string[];
    take: number;
  }) {
    const slots = await prisma.timesheetApproval.findMany({
      where: {
        status: "PENDING",
        timesheet: { organizationId: input.organizationId, status: "SUBMITTED", deletedAt: null },
        OR: [
          { approverId: input.ownApproverId },
          ...(input.standInAdminIds.length
            ? [{ approverId: { in: input.standInAdminIds }, fallbackFrom: { not: null } }]
            : []),
        ],
      },
      select: { timesheetId: true },
      distinct: ["timesheetId"],
      take: input.take,
    });
    if (slots.length === 0) return [];
    return prisma.timesheet.findMany({
      where: { id: { in: slots.map((s) => s.timesheetId) } },
      select: {
        ...sheetSelect,
        user: { select: { id: true, name: true, avatarUrl: true } },
        policy: { select: { approvalMode: true } },
        approvals: {
          select: {
            id: true,
            round: true,
            relation: true,
            projectId: true,
            approverId: true,
            fallbackFrom: true,
            sequence: true,
            status: true,
          },
          orderBy: [{ round: "asc" }, { sequence: "asc" }],
        },
      },
      orderBy: [{ submittedAt: "desc" }, { id: "asc" }],
    });
  },

  /**
   * Live logged minutes per sheet, split by the line's project (null = none)
   * and by the billable flag stored on each log (37 BR-10).
   */
  async minutesBySheetAndProject(timesheetIds: string[]) {
    if (timesheetIds.length === 0) return [];
    const rows = await prisma.timesheetRow.findMany({
      where: { timesheetId: { in: timesheetIds }, deletedAt: null },
      select: { id: true, timesheetId: true, projectId: true, issue: { select: { projectId: true } } },
    });
    if (rows.length === 0) return [];
    const sums = await prisma.workLog.groupBy({
      by: ["timesheetRowId", "billable"],
      where: { timesheetRowId: { in: rows.map((r) => r.id) }, deletedAt: null },
      _sum: { minutes: true },
    });
    const total = new Map<string, number>();
    const billable = new Map<string, number>();
    for (const x of sums) {
      const m = x._sum.minutes ?? 0;
      total.set(x.timesheetRowId, (total.get(x.timesheetRowId) ?? 0) + m);
      if (x.billable) billable.set(x.timesheetRowId, (billable.get(x.timesheetRowId) ?? 0) + m);
    }
    return rows.map((r) => ({
      timesheetId: r.timesheetId,
      projectId: r.issue ? r.issue.projectId : r.projectId,
      minutes: total.get(r.id) ?? 0,
      billableMinutes: billable.get(r.id) ?? 0,
    }));
  },

  /**
   * The approvals inbox's Decided list (ADR-0083 §3): slots this person
   * approved or returned, newest decision first, keyset on (decidedAt, id) —
   * the (approverId, decidedAt DESC, id) index.
   */
  decidedSlots(input: {
    organizationId: string;
    approverId: string;
    periodStart?: Date;
    userId?: string;
    after?: { decidedAt: Date; id: string };
    take: number;
  }) {
    return prisma.timesheetApproval.findMany({
      where: {
        approverId: input.approverId,
        status: { in: ["APPROVED", "RETURNED"] },
        decidedAt: { not: null },
        timesheet: {
          organizationId: input.organizationId,
          deletedAt: null,
          ...(input.periodStart ? { periodStart: input.periodStart } : {}),
          ...(input.userId ? { userId: input.userId } : {}),
        },
        ...(input.after
          ? {
              OR: [
                { decidedAt: { lt: input.after.decidedAt } },
                { decidedAt: input.after.decidedAt, id: { lt: input.after.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ decidedAt: "desc" }, { id: "desc" }],
      take: input.take,
      select: {
        id: true,
        round: true,
        relation: true,
        projectId: true,
        approverId: true,
        fallbackFrom: true,
        status: true,
        decidedAt: true,
        timesheet: {
          select: {
            ...sheetSelect,
            user: { select: { id: true, name: true, avatarUrl: true } },
            approvals: { select: { relation: true, projectId: true, approverId: true } },
          },
        },
      },
    });
  },

  /** How many weeks (sheet × round) this person has decided. */
  async decidedWeekCount(input: { organizationId: string; approverId: string; periodStart?: Date; userId?: string }) {
    const groups = await prisma.timesheetApproval.groupBy({
      by: ["timesheetId", "round"],
      where: {
        approverId: input.approverId,
        status: { in: ["APPROVED", "RETURNED"] },
        decidedAt: { not: null },
        timesheet: {
          organizationId: input.organizationId,
          deletedAt: null,
          ...(input.periodStart ? { periodStart: input.periodStart } : {}),
          ...(input.userId ? { userId: input.userId } : {}),
        },
      },
    });
    return groups.length;
  },

  // ── Team timesheets (ADR-0083 §4): three reads, never one per person ─────

  /**
   * One page of active people for the Team view, by name. `userIds` null means
   * the whole organization (a VIEW_TIME_REPORTS holder). `status` narrows by
   * the week's state for `periodStart`.
   */
  teamPeople(input: TeamPeopleFilter & { after?: { name: string; id: string }; take: number }) {
    return prisma.user.findMany({
      where: {
        AND: [
          teamPeopleWhere(input),
          ...(input.after
            ? [{ OR: [{ name: { gt: input.after.name } }, { name: input.after.name, id: { gt: input.after.id } }] }]
            : []),
        ],
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: input.take,
      select: {
        id: true,
        name: true,
        avatarUrl: true,
        teamMemberships: { select: { team: { select: { name: true } } }, take: 1 },
      },
    });
  },

  /** How many people teamPeople would list across all pages (the pager's total under a search). */
  teamPeopleMatching(input: TeamPeopleFilter) {
    return prisma.user.count({ where: teamPeopleWhere(input) });
  },

  /** How many active people the scope holds (the People tile). */
  teamPeopleCount(input: {
    organizationId: string;
    userIds: string[] | null;
    excludeUserId: string;
    noTeam: boolean;
    q?: string;
  }) {
    return prisma.user.count({
      where: {
        organizationId: input.organizationId,
        isActive: true,
        deletedAt: null,
        id: { not: input.excludeUserId, ...(input.userIds ? { in: input.userIds } : {}) },
        ...(input.noTeam ? { teamMemberships: { none: {} } } : {}),
        ...(input.q ? { name: insensitiveContains(input.q) } : {}),
      },
    });
  },

  /** The scope's sheets for one period, counted by status (the summary tiles). */
  async teamStatusCounts(input: {
    organizationId: string;
    userIds: string[] | null;
    excludeUserId: string;
    noTeam: boolean;
    q?: string;
    periodStart: Date;
  }) {
    const rows = await prisma.timesheet.groupBy({
      by: ["status"],
      where: {
        organizationId: input.organizationId,
        periodStart: input.periodStart,
        deletedAt: null,
        user: {
          isActive: true,
          deletedAt: null,
          id: { not: input.excludeUserId, ...(input.userIds ? { in: input.userIds } : {}) },
          ...(input.noTeam ? { teamMemberships: { none: {} } } : {}),
          ...(input.q ? { name: insensitiveContains(input.q) } : {}),
        },
      },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.status, r._count._all]));
  },

  /** The page's sheets for one period, in one read by (userId, periodStart). */
  sheetsForUsers(userIds: string[], periodStart: Date) {
    if (userIds.length === 0) return Promise.resolve([]);
    return prisma.timesheet.findMany({
      where: { userId: { in: userIds }, periodStart, deletedAt: null },
      select: sheetSelect,
    });
  },

  /** Minutes per person per day over a period, in one grouped read. */
  async dayMinutesByUser(organizationId: string, userIds: string[], from: Date, to: Date) {
    if (userIds.length === 0) return [];
    const rows = await prisma.workLog.groupBy({
      by: ["userId", "workDate"],
      where: { organizationId, userId: { in: userIds }, deletedAt: null, workDate: { gte: from, lte: to } },
      _sum: { minutes: true },
    });
    return rows.map((r) => ({ userId: r.userId, workDate: r.workDate, minutes: r._sum.minutes ?? 0 }));
  },

  skipPending(timesheetId: string, round: number) {
    return prisma.timesheetApproval.updateMany({
      where: { timesheetId, round, status: "PENDING" },
      data: { status: "SKIPPED", decidedAt: new Date() },
    });
  },

  // ── People for approver resolution (ADR-0059 §6.3) ────────────────────────

  async teamManagerOf(userId: string): Promise<string | null> {
    const membership = await prisma.teamMembership.findUnique({
      where: { userId },
      select: { team: { select: { managerId: true, deletedAt: true } } },
    });
    if (!membership || membership.team.deletedAt) return null;
    return membership.team.managerId;
  },

  async teamIdOf(userId: string): Promise<string | null> {
    const membership = await prisma.teamMembership.findUnique({
      where: { userId },
      select: { teamId: true },
    });
    return membership?.teamId ?? null;
  },

  async functionalManagerOf(userId: string): Promise<string | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { functionalManager: { select: { id: true, isActive: true, deletedAt: true } } },
    });
    const m = user?.functionalManager;
    return m && m.isActive && !m.deletedAt ? m.id : null;
  },

  projectLeads(projectIds: string[]) {
    return prisma.projectMember.findMany({
      where: {
        projectId: { in: projectIds },
        role: "LEAD",
        deletedAt: null,
        user: { isActive: true, deletedAt: null },
      },
      select: { projectId: true, userId: true },
    });
  },

  async orgAdminIds(organizationId: string): Promise<string[]> {
    const admins = await prisma.user.findMany({
      where: { organizationId, orgRole: "ADMIN", isActive: true, deletedAt: null },
      select: { id: true },
    });
    return admins.map((a) => a.id);
  },

  userName(userId: string) {
    return prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  },

  projectNames(ids: string[]) {
    return prisma.project.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  },

  // ── Lookups for adding / editing rows ─────────────────────────────────────

  // Every default the billable chain reads for one work item (BR-10). For an
  // issue the project and client come from the issue; for an activity, from
  // its tags.
  async billableDefaults(item: WorkItem) {
    if (item.issueId) {
      const issue = await prisma.issue.findUnique({
        where: { id: item.issueId },
        select: {
          defaultBillable: true,
          project: { select: { defaultBillable: true, client: { select: { defaultBillable: true } } } },
        },
      });
      return {
        issueDefault: issue?.defaultBillable ?? null,
        activityDefault: null,
        projectDefault: issue?.project.defaultBillable ?? null,
        clientDefault: issue?.project.client?.defaultBillable ?? null,
      };
    }
    const [activity, project, client] = await Promise.all([
      item.activityId
        ? prisma.activity.findUnique({ where: { id: item.activityId }, select: { billable: true } })
        : null,
      item.projectId
        ? prisma.project.findUnique({
            where: { id: item.projectId },
            select: { defaultBillable: true, client: { select: { defaultBillable: true } } },
          })
        : null,
      item.clientId
        ? prisma.client.findUnique({ where: { id: item.clientId }, select: { defaultBillable: true } })
        : null,
    ]);
    return {
      issueDefault: null,
      activityDefault: activity?.billable ?? null,
      projectDefault: project?.defaultBillable ?? null,
      clientDefault: client?.defaultBillable ?? project?.client?.defaultBillable ?? null,
    };
  },

  issueForRow(issueId: string) {
    return prisma.issue.findFirst({
      where: { id: issueId, deletedAt: null },
      select: {
        id: true,
        projectId: true,
        project: { select: { organizationId: true, status: true, deletedAt: true } },
      },
    });
  },

  projectInOrg(projectId: string, organizationId: string) {
    return prisma.project.findFirst({
      where: { id: projectId, organizationId, deletedAt: null },
      select: { id: true },
    });
  },

  clientInOrg(clientId: string, organizationId: string) {
    return prisma.client.findFirst({
      where: { id: clientId, organizationId, deletedAt: null, archivedAt: null },
      select: { id: true },
    });
  },

  // Issues the caller can log time on (module 19 BR-1): non-archived projects
  // in their org where they are LEAD/MEMBER — or any such project for an org
  // ADMIN, who elevates to LEAD (ADR-0024).
  pickerIssues(input: {
    organizationId: string;
    userId: string;
    isAdmin: boolean;
    where: Prisma.IssueWhereInput;
    take: number;
  }) {
    return prisma.issue.findMany({
      where: {
        deletedAt: null,
        project: {
          organizationId: input.organizationId,
          deletedAt: null,
          status: { not: "ARCHIVED" },
          ...(input.isAdmin
            ? {}
            : { members: { some: { userId: input.userId, deletedAt: null, role: { in: ["LEAD", "MEMBER"] } } } }),
        },
        ...input.where,
      },
      select: { id: true, key: true, title: true, project: { select: { name: true } } },
      orderBy: { updatedAt: "desc" },
      take: input.take,
    });
  },

  workedIssueIds(timesheetId: string) {
    return prisma.workLog.findMany({
      where: { timesheetId, deletedAt: null, issueId: { not: null } },
      distinct: ["issueId"],
      select: { issueId: true },
    });
  },
};

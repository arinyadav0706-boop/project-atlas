import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/shared/lib/db";
import { WorkLogService } from "@/features/time-tracking/services/work-log.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { HomeService } from "@/features/home/services/home.service";
import { orgClock, orgToday } from "@/shared/lib/org-day.server";
import { ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// ADR-0095 against a real Postgres: "today" is the organization's, read from
// the timesheet policy's zone, for work logs, due filters, cards and Home.
// Only Date is faked, so Prisma's own timers run normally.

const IST = "Asia/Kolkata";
// Tuesday 29 Dec 2026, 01:30 IST — still Monday 28 Dec in UTC.
const TUE_0130_IST = new Date("2026-12-28T20:00:00.000Z");
// Monday 28 Dec 2026, 00:30 IST — still Sunday 27 Dec in UTC.
const MON_0030_IST = new Date("2026-12-27T19:00:00.000Z");

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(() => prisma.$disconnect());

async function seed(tag: string, timezone: string | null) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  if (timezone) {
    await prisma.timesheetPolicy.create({
      data: { organizationId: org.id, effectiveFrom: new Date("2000-01-03T00:00:00.000Z"), timezone },
    });
  }
  const user = await prisma.user.create({
    data: { organizationId: org.id, email: `dev@${tag}.example.com`, name: "Dev" },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: tag.toUpperCase().slice(0, 6), name: tag, createdBy: user.id },
  });
  await prisma.projectMember.create({ data: { projectId: project.id, userId: user.id, role: "LEAD" } });
  let n = 0;
  const issue = async (title: string, due: string | null) => {
    n += 1;
    return prisma.issue.create({
      data: {
        projectId: project.id,
        statusId: await statusFor(project.id),
        key: `${project.key}-${n}`,
        type: "TASK",
        title,
        reporterId: user.id,
        assigneeId: user.id,
        dueDate: due ? new Date(`${due}T00:00:00.000Z`) : null,
        rank: `r${String(n).padStart(4, "0")}`,
      },
    });
  };
  const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, user, project, issue, actor };
}

const at = (instant: Date) => vi.useFakeTimers({ toFake: ["Date"], now: instant });

describe("the organization's clock", () => {
  it("is the policy's zone, and UTC for an organization without one", async () => {
    const ist = await seed("tzist", IST);
    const none = await seed("tznone", null);
    at(TUE_0130_IST);
    expect((await orgToday(ist.org.id)).toISOString()).toBe("2026-12-29T00:00:00.000Z");
    expect((await orgToday(none.org.id)).toISOString()).toBe("2026-12-28T00:00:00.000Z");
    const clock = await orgClock(ist.org.id);
    expect(clock).toMatchObject({ timeZone: IST, todayIso: "2026-12-29" });
    expect(clock.weekStart.toISOString()).toBe("2026-12-28T00:00:00.000Z");
  });
});

describe("work log: not in the future (19 BR-2)", () => {
  it("accepts today in IST at 01:30, which the UTC date called the future", async () => {
    const s = await seed("wlist", IST);
    const issue = await s.issue("Task", null);
    at(TUE_0130_IST);
    const log = await WorkLogService.create(s.actor, issue.id, { minutes: 30, workDate: "2026-12-29" });
    expect(log.workDate).toBe("2026-12-29");
    // Into the IST week that began on Monday the 28th.
    const sheet = await prisma.workLog.findUniqueOrThrow({ where: { id: log.id }, select: { timesheet: { select: { periodStart: true } } } });
    expect(sheet.timesheet.periodStart.toISOString()).toBe("2026-12-28T00:00:00.000Z");
  });

  it("refuses tomorrow on the org's clock", async () => {
    const s = await seed("wlfut", IST);
    const issue = await s.issue("Task", null);
    at(TUE_0130_IST);
    await expect(
      WorkLogService.create(s.actor, issue.id, { minutes: 30, workDate: "2026-12-30" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("refuses an edit that moves a log into the future, and allows one into today", async () => {
    const s = await seed("wledit", IST);
    const issue = await s.issue("Task", null);
    at(TUE_0130_IST);
    const log = await WorkLogService.create(s.actor, issue.id, { minutes: 30, workDate: "2026-12-28" });
    await expect(
      WorkLogService.update(s.actor, log.id, { minutes: 30, workDate: "2026-12-30", expectedVersion: log.version }),
    ).rejects.toBeInstanceOf(ValidationError);
    const moved = await WorkLogService.update(s.actor, log.id, {
      minutes: 30,
      workDate: "2026-12-29",
      expectedVersion: log.version,
    });
    expect(moved.workDate).toBe("2026-12-29");
  });

  it("keeps UTC for an organization on UTC: the 29th is still the future at 20:00Z on the 28th", async () => {
    const s = await seed("wlutc", "UTC");
    const issue = await s.issue("Task", null);
    at(TUE_0130_IST);
    await expect(
      WorkLogService.create(s.actor, issue.id, { minutes: 30, workDate: "2026-12-29" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("due filters and cards in IST", () => {
  it("starts this week on the org's Monday while UTC is still on Sunday", async () => {
    const s = await seed("dueweek", IST);
    await s.issue("sunday", "2026-12-27");
    await s.issue("monday", "2026-12-28");
    await s.issue("next sunday", "2027-01-03");
    await s.issue("next monday", "2027-01-04");
    at(MON_0030_IST);
    const titles = async (due: "THIS_WEEK" | "OVERDUE") =>
      (await IssueService.list(s.actor, s.project.id, { filter: { due } })).items.map((i) => i.title).sort();
    expect(await titles("THIS_WEEK")).toEqual(["monday", "next sunday"]);
    // Sunday's work is yesterday on the org's clock.
    expect(await titles("OVERDUE")).toEqual(["sunday"]);
  });

  it("flags a card overdue from the org's midnight, and never on its due day", async () => {
    const s = await seed("duecard", IST);
    await s.issue("due monday", "2026-12-28");
    await s.issue("due tuesday", "2026-12-29");
    at(TUE_0130_IST);
    const cards = (await IssueService.list(s.actor, s.project.id)).items;
    const overdue = Object.fromEntries(cards.map((c) => [c.title, c.dueOverdue]));
    expect(overdue).toEqual({ "due monday": true, "due tuesday": false });
  });

  it("counts Home's Due this week and Overdue on the org's days", async () => {
    const s = await seed("duehome", IST);
    await s.issue("sunday", "2026-12-27");
    await s.issue("monday", "2026-12-28");
    await s.issue("friday", "2027-01-01");
    at(MON_0030_IST);
    const summary = await HomeService.summary(s.actor, [s.project.id], "week");
    expect(summary.due).toBe(2);
    expect(summary.overdue).toBe(1);
  });
});

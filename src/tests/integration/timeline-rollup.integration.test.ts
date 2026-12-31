import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "@/shared/lib/db";
import { addDays, startOfDay } from "@/shared/lib/day";
import { TimelineService } from "@/features/timeline/services/timeline.service";
import { TimelineRepository } from "@/features/timeline/repositories/timeline.repository";
import { issueFilterWhere } from "@/features/issues/repositories/issue-filter.repository";
import { spanOf, toDayString, unionSpan } from "@/features/timeline/lib/scale";
import type { Span } from "@/features/timeline/lib/scale";
import { withOrgToday } from "@/shared/lib/org-day.server";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";
import { inEachSessionZone } from "./helpers/session-zone";

// PERF-31: the undated-epic roll-up moved from JavaScript (every undated epic
// and every dated child read, rolled up, then cut at 200) into the database
// (grouped min/max, ordered and limited there). The old implementation is kept
// below as the oracle, and the new read must give the same bars, the same
// tray and the same totals on a project with more than 200 epics.

const MAX_ROWS = 200;
const MAX_TRAY = 50;
const COUNT_CAP = 10_000;

interface Bar {
  key: string;
  startDate: string | null;
  dueDate: string | null;
  rolledUp: boolean;
}

/** The read as it was before PERF-31, trimmed to what the chart shows. */
async function oracle(organizationId: string, projectId: string, applied: IssueFilter) {
  const filter = await withOrgToday(organizationId, applied);
  const wantsEpics = filter.type ? filter.type === "EPIC" : filter.subtask !== "only";
  const [dated, unscheduled, undated, scheduledCount, unscheduledCount] = await Promise.all([
    TimelineRepository.datedIssues(projectId, filter, [], MAX_ROWS),
    TimelineRepository.unscheduledIssues(projectId, filter, [], MAX_TRAY),
    wantsEpics
      ? prisma.issue.findMany({
          where: {
            ...issueFilterWhere({ projectIds: [projectId] }, filter, []),
            type: "EPIC",
            dueDate: null,
          },
          select: { id: true, key: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        })
      : Promise.resolve([]),
    TimelineRepository.countByScheduled(projectId, filter, [], true, COUNT_CAP),
    TimelineRepository.countByScheduled(projectId, filter, [], false, COUNT_CAP),
  ]);
  const children = undated.length
    ? await prisma.issue.findMany({
        where: { epicId: { in: undated.map((e) => e.id) }, deletedAt: null, dueDate: { not: null } },
        select: { epicId: true, startDate: true, dueDate: true },
      })
    : [];
  const spans = new Map<string, Span[]>();
  for (const c of children) {
    const span = spanOf({ startDate: c.startDate, dueDate: c.dueDate });
    if (!c.epicId || !span) continue;
    spans.set(c.epicId, [...(spans.get(c.epicId) ?? []), span]);
  }
  const rolled: Bar[] = [];
  const rolledIds = new Set<string>();
  for (const e of undated) {
    const union = unionSpan(spans.get(e.id) ?? []);
    if (!union) continue;
    rolledIds.add(e.id);
    rolled.push({
      key: e.key,
      startDate: toDayString(union.start),
      dueDate: toDayString(union.end),
      rolledUp: true,
    });
  }
  const datedBars: Bar[] = dated.map((r) => ({
    key: r.key,
    startDate: r.startDate ? toDayString(r.startDate) : null,
    dueDate: r.dueDate ? toDayString(r.dueDate) : null,
    rolledUp: false,
  }));
  const byDue = [...datedBars, ...rolled].sort((a, b) => {
    const aDue = a.dueDate ?? "";
    const bDue = b.dueDate ?? "";
    return aDue === bDue ? a.key.localeCompare(b.key) : aDue.localeCompare(bDue);
  });
  const truncated = byDue.length > MAX_ROWS;
  const rows = (truncated ? byDue.slice(0, MAX_ROWS) : byDue).sort((a, b) => {
    const aStart = a.startDate ?? a.dueDate ?? "";
    const bStart = b.startDate ?? b.dueDate ?? "";
    return aStart === bStart ? a.key.localeCompare(b.key) : aStart.localeCompare(bStart);
  });
  return {
    rows,
    truncated,
    unscheduled: unscheduled.filter((r) => !rolledIds.has(r.id)).map((r) => r.key),
    scheduledTotal: Math.min(scheduledCount + rolled.length, COUNT_CAP),
    unscheduledTotal: Math.min(Math.max(unscheduledCount - rolled.length, 0), COUNT_CAP),
  };
}

async function current(actor: Actor, projectId: string, filter: IssueFilter) {
  const res = await TimelineService.get(actor, projectId, filter);
  return {
    rows: res.rows.map((r): Bar => ({
      key: r.key,
      startDate: r.startDate,
      dueDate: r.dueDate,
      rolledUp: r.rolledUp,
    })),
    truncated: res.truncated,
    unscheduled: res.unscheduled.map((r) => r.key),
    scheduledTotal: res.scheduledTotal,
    unscheduledTotal: res.unscheduledTotal,
  };
}

// A fixed sequence, so a failure reproduces.
let seed = 7;
function rand(n: number): number {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed % n;
}

/** Day `d` after 2026-09-01 at a time that varies, so days are cut from instants. */
function at(d: number, late = false): Date {
  const day = new Date(Date.UTC(2026, 8, 1) + d * 86_400_000);
  if (late) day.setUTCHours(23, 30);
  return day;
}

let actor: Actor;
let projectId: string;
let organizationId: string;

beforeAll(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
  const org = await prisma.organization.create({ data: { name: "ru", domain: "ru.example.com" } });
  organizationId = org.id;
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: "lead-ru@x.com", name: "lead", orgRole: "MEMBER" },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: "RU", name: "Roll-up" },
  });
  projectId = project.id;
  await prisma.projectMember.create({ data: { projectId, userId: lead.id, role: "LEAD" } });
  actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  const statusId = await statusFor(projectId, "TODO");

  let n = 0;
  type Row = {
    id: string;
    key: string;
    type: "EPIC" | "TASK" | "SUBTASK";
    title: string;
    epicId?: string | null;
    startDate?: Date | null;
    dueDate?: Date | null;
    deletedAt?: Date | null;
    rank: string;
  };
  const rows: Row[] = [];
  const add = (r: Omit<Row, "id" | "key" | "rank" | "title"> & { title?: string }): string => {
    const id = randomUUID();
    n += 1;
    // Ranks shuffled so the tray (first 50 undated by rank) mixes every kind.
    rows.push({ ...r, id, key: `RU-${n}`, title: r.title ?? `issue ${n}`, rank: `r${String(rand(1e6)).padStart(7, "0")}-${n}` });
    return id;
  };

  // 100 dated tasks, half with a start.
  for (let i = 0; i < 100; i++) {
    const due = rand(50);
    add({ type: "TASK", dueDate: at(due, i % 3 === 0), startDate: i % 2 ? at(due - rand(10)) : null, title: i % 2 ? "alpha task" : "beta task" });
  }
  // 60 epics with dates of their own; their children must not move them.
  for (let i = 0; i < 60; i++) {
    const due = rand(50);
    const epic = add({ type: "EPIC", dueDate: at(due), startDate: at(due - 5), title: i % 2 ? "alpha epic" : "beta epic" });
    add({ type: "TASK", epicId: epic, dueDate: at(due + 20) });
  }
  // 320 undated epics — more than the cut on their own — rolled up from 1–4 children: starts before, after (bad)
  // and missing; times near midnight; subtasks; and deleted or undated
  // children that must not count.
  for (let i = 0; i < 320; i++) {
    const epic = add({ type: "EPIC", title: i % 2 ? "alpha rolled" : "beta rolled" });
    const kids = 1 + rand(4);
    for (let k = 0; k < kids; k++) {
      const due = rand(50);
      const startKind = rand(3);
      add({
        type: k === 3 ? "SUBTASK" : "TASK",
        epicId: epic,
        dueDate: at(due, rand(2) === 0),
        startDate: startKind === 0 ? null : startKind === 1 ? at(due - rand(15)) : at(due + 1 + rand(5)),
      });
    }
    if (i % 5 === 0) add({ type: "TASK", epicId: epic, dueDate: at(-30), startDate: at(-40), deletedAt: new Date() });
    if (i % 7 === 0) add({ type: "TASK", epicId: epic, startDate: at(-50) });
  }
  // 40 epics with nothing to roll up: no children, an undated child, or only
  // a deleted dated child.
  for (let i = 0; i < 40; i++) {
    const epic = add({ type: "EPIC", title: i % 2 ? "alpha bare" : "beta bare" });
    if (i % 3 === 1) add({ type: "TASK", epicId: epic });
    if (i % 3 === 2) add({ type: "TASK", epicId: epic, dueDate: at(1), deletedAt: new Date() });
  }

  await prisma.issue.createMany({
    data: rows.map((r) => ({
      ...r,
      projectId,
      status: "TODO" as const,
      statusId,
      priority: "MEDIUM" as const,
      reporterId: lead.id,
    })),
  });
}, 60_000);

afterAll(() => prisma.$disconnect());

describe("Timeline undated-epic roll-up in SQL (PERF-31)", () => {
  const filters: [string, IssueFilter][] = [
    ["no filter", {}],
    ["epics only", { type: "EPIC" }],
    ["a search", { search: "alpha" }],
    // Nothing but roll-ups, so the cut falls among them and the same-day ties
    // at the database's limit decide which epics make it.
    ["rolled-up epics only", { search: "rolled" }],
    ["tasks only (no roll-up)", { type: "TASK" }],
    ["subtasks only (no roll-up)", { subtask: "only" }],
  ];

  it.each(filters)("draws the same bars, tray and totals as the JavaScript roll-up: %s", async (_, filter) => {
    const expected = await oracle(organizationId, projectId, filter);
    const actual = await current(actor, projectId, filter);
    expect(actual).toEqual(expected);
  });

  it("is a real test: the project truncates, and rolled-up epics land on the chart and in the tray", async () => {
    const expected = await oracle(organizationId, projectId, {});
    expect(expected.truncated).toBe(true);
    expect(expected.rows.filter((r) => r.rolledUp).length).toBeGreaterThan(20);
    // Some rolled-up epics miss the 200 and are still kept out of the tray.
    expect(expected.scheduledTotal).toBeGreaterThan(MAX_ROWS + 20);
    expect(expected.unscheduled.length).toBeGreaterThan(0);
  });

  it("reads at most the cut plus one day's ties from the database", async () => {
    const filter = await withOrgToday(organizationId, {});
    const groups = await TimelineRepository.epicRollUps(projectId, filter, [], MAX_ROWS + 1);
    expect(groups.length).toBeGreaterThanOrEqual(MAX_ROWS + 1);
    const days = groups.map((g) => toDayString(g._max.dueDate!));
    const boundary = days[MAX_ROWS]!;
    expect(days.slice(MAX_ROWS + 1).every((d) => d === boundary)).toBe(true);
    expect(groups.length).toBeLessThan(320);
  });
});

// PERF-38: `epicRollUps` became raw SQL driven from the epics (a LATERAL per
// epic over `issues_epicId_idx`, the boundary-day ties folded into the same
// statement). The Prisma groupBy it replaced, both reads, is the oracle here,
// on a fixture built to put many epics on the boundary day: children due at
// 00:00, midday and 23:59:59.999, children in another project (BR-6),
// deleted and undated children, and epics that must not roll up at all.

/** `epicRollUps` as it was before PERF-38. */
async function groupByOracle(projectId: string, filter: IssueFilter, take: number) {
  const where = {
    deletedAt: null,
    dueDate: { not: null },
    epic: { is: { ...issueFilterWhere({ projectIds: [projectId] }, filter, []), type: "EPIC" as const, dueDate: null } },
  };
  const first = await prisma.issue.groupBy({
    by: ["epicId"],
    where,
    _min: { startDate: true, dueDate: true },
    _max: { dueDate: true },
    orderBy: [{ _max: { dueDate: "asc" } }, { epicId: "asc" }],
    take,
  });
  const last = first.at(-1)?._max.dueDate;
  if (first.length < take || !last) return first;
  const day = startOfDay(last);
  const ties = await prisma.issue.groupBy({
    by: ["epicId"],
    where,
    _min: { startDate: true, dueDate: true },
    _max: { dueDate: true },
    orderBy: [{ _max: { dueDate: "asc" } }, { epicId: "asc" }],
    having: { dueDate: { _max: { gte: day, lt: addDays(day, 1) } } },
  });
  const seen = new Set(first.map((g) => g.epicId));
  return [...first, ...ties.filter((g) => !seen.has(g.epicId))];
}

type Grouped = {
  epicId: string | null;
  _min: { startDate: Date | null; dueDate: Date | null };
  _max: { dueDate: Date | null };
};
const flat = (gs: Grouped[]) =>
  gs.map((g) => [g.epicId, g._min.startDate?.toISOString() ?? null, g._min.dueDate?.toISOString() ?? null, g._max.dueDate?.toISOString() ?? null]);

describe("Timeline roll-up read from the epics, boundary-day ties (PERF-38)", () => {
  let tiesProject: string;
  let otherProject: string;
  let labelId: string;
  const ROLLED = 60;

  beforeAll(async () => {
    const lead = await prisma.user.create({
      data: { organizationId, email: "lead-ti@x.com", name: "lead ti", orgRole: "MEMBER" },
    });
    tiesProject = (await createProjectWithStatuses({ data: { organizationId, key: "TI", name: "Ties" } })).id;
    otherProject = (await createProjectWithStatuses({ data: { organizationId, key: "TO", name: "Ties other" } })).id;
    labelId = (await prisma.label.create({ data: { organizationId, name: "ties", color: "#000" } })).id;
    const status = { [tiesProject]: await statusFor(tiesProject, "TODO"), [otherProject]: await statusFor(otherProject, "TODO") };

    let n = 0;
    type Fields = { type: "EPIC" | "TASK"; epicId?: string; dueDate?: Date | null; startDate?: Date | null; deletedAt?: Date | null };
    const rows: (Fields & { id: string; projectId: string; key: string; title: string; rank: string; statusId: string })[] = [];
    const add = (projectId: string, r: Fields): string => {
      const id = randomUUID();
      n += 1;
      rows.push({
        ...r,
        id,
        projectId,
        key: `${projectId === tiesProject ? "TI" : "TO"}-${n}`,
        title: `tie ${n}`,
        rank: `t${String(n).padStart(6, "0")}`,
        statusId: status[projectId]!,
      });
      return id;
    };
    // Five days, three instants each: the 23:59:59.999 child is the last
    // moment of its day and must tie with that day's midnight, not the next.
    const instant = (d: number, k: number) => {
      const day = Date.UTC(2026, 9, 1) + d * 86_400_000;
      return new Date(k === 0 ? day : k === 1 ? day + 12 * 3_600_000 : day + 86_400_000 - 1);
    };
    const labelled: string[] = [];
    for (let i = 0; i < ROLLED; i++) {
      const epic = add(tiesProject, { type: "EPIC" });
      if (i % 3 === 0) labelled.push(epic);
      const kids = 1 + rand(3);
      for (let k = 0; k < kids; k++) {
        const d = rand(5);
        add(tiesProject, { type: "TASK", epicId: epic, dueDate: instant(d, rand(3)), startDate: rand(2) ? instant(d - rand(4), 0) : null });
      }
      // BR-6: a child in another project counts, and here it is the latest.
      if (i % 4 === 0) add(otherProject, { type: "TASK", epicId: epic, dueDate: instant(4, rand(3)), startDate: instant(-3, 0) });
      if (i % 5 === 0) add(tiesProject, { type: "TASK", epicId: epic, dueDate: instant(9, 0), startDate: instant(-9, 0), deletedAt: new Date() });
      if (i % 6 === 0) add(tiesProject, { type: "TASK", epicId: epic, startDate: instant(-8, 0) });
    }
    // Never rolled up for this project: nothing live and dated to span; an
    // epic with dates of its own; a deleted epic; another project's epic
    // whose children sit here.
    add(tiesProject, { type: "EPIC" });
    const onlyDeleted = add(tiesProject, { type: "EPIC" });
    add(tiesProject, { type: "TASK", epicId: onlyDeleted, dueDate: instant(0, 0), deletedAt: new Date() });
    const dated = add(tiesProject, { type: "EPIC", dueDate: instant(2, 0) });
    add(tiesProject, { type: "TASK", epicId: dated, dueDate: instant(0, 0) });
    const deletedEpic = add(tiesProject, { type: "EPIC", deletedAt: new Date() });
    add(tiesProject, { type: "TASK", epicId: deletedEpic, dueDate: instant(0, 0) });
    const foreign = add(otherProject, { type: "EPIC" });
    add(tiesProject, { type: "TASK", epicId: foreign, dueDate: instant(1, 1) });

    await prisma.issue.createMany({
      data: rows.map((r) => ({ ...r, status: "TODO" as const, priority: "MEDIUM" as const, reporterId: lead.id })),
    });
    await prisma.issueLabel.createMany({ data: labelled.map((issueId) => ({ issueId, labelId })) });
  }, 60_000);

  it("returns exactly the groupBy's roll-ups, cut and ties for every take, filter and session zone", async () => {
    const filters: [string, IssueFilter][] = [
      ["no filter", {}],
      ["open only", { openOnly: true }],
      // Outside `issueWhereSql`, so the epics come from Prisma by id.
      ["a label", { labelIds: [labelId] }],
    ];
    await inEachSessionZone(async (zone) => {
      for (const [name, applied] of filters) {
        const filter = await withOrgToday(organizationId, applied);
        for (const projectId of [tiesProject, otherProject]) {
          for (let take = 1; take <= ROLLED + 2; take++) {
            const expected = flat(await groupByOracle(projectId, filter, take));
            const actual = flat(await TimelineRepository.epicRollUps(projectId, filter, [], take));
            expect(actual, `${zone} ${name} ${projectId === tiesProject ? "TI" : "TO"} take ${take}`).toEqual(expected);
          }
        }
      }
    });
  }, 120_000);

  it("is a real test: cuts land inside a day, ties are added, and the other project's children count", async () => {
    const filter = await withOrgToday(organizationId, {});
    const all = await groupByOracle(tiesProject, filter, ROLLED + 10);
    expect(all.length).toBe(ROLLED);
    let tiedCuts = 0;
    for (let take = 1; take < ROLLED; take++) {
      if ((await groupByOracle(tiesProject, filter, take)).length > take) tiedCuts += 1;
    }
    expect(tiedCuts).toBeGreaterThan(ROLLED / 2);
    const lastMoments = all.filter((g) => g._max.dueDate!.getUTCHours() === 23);
    expect(lastMoments.length).toBeGreaterThan(0);
    // The other project's epic rolls up from a child in this one, and only there.
    const other = await TimelineRepository.epicRollUps(otherProject, filter, [], 10);
    expect(other).toHaveLength(1);
  });
});

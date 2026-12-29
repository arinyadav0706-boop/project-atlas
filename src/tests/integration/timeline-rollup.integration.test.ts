import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "@/shared/lib/db";
import { TimelineService } from "@/features/timeline/services/timeline.service";
import { TimelineRepository } from "@/features/timeline/repositories/timeline.repository";
import { issueFilterWhere } from "@/features/issues/repositories/issue-filter.repository";
import { spanOf, toDayString, unionSpan } from "@/features/timeline/lib/scale";
import type { Span } from "@/features/timeline/lib/scale";
import { withOrgToday } from "@/shared/lib/org-day.server";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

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

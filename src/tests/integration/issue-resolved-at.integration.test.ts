import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { BulkEditService } from "@/features/bulk-edit/services/bulk-edit.service";
import { WorkflowService } from "@/features/workflow/services/workflow.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { HomeService } from "@/features/home/services/home.service";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { toDayString } from "@/shared/lib/day";
import type { Actor } from "@/shared/types/actor";

// ADR-0088 against a real Postgres: every status writer keeps
// `Issue.resolvedAt` set exactly when the category is DONE (04_issues BR-17),
// the `completedFrom/To` filter reads it (BR-17), Home's Completed count and
// the list its card opens agree (02_home BR-10, audit H-14), and the
// migration's backfill picks the right moment from the audit log.
//
// The automation and merge-transition writers go through
// `IssueService.transition`; their own files assert the column too
// (automations, code-integration).

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: `lead-${tag}@x.com`, name: "Lead" },
  });
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  const project = await ProjectService.create(actor, { key: `R${tag}`.toUpperCase().slice(0, 8), name: "Project" });
  const statuses = await WorkflowService.listStatuses(actor, project.id);
  const by = (category: string) => statuses.find((s) => s.category === category)!;
  return { org, lead, actor, project, todo: by("TODO"), progress: by("IN_PROGRESS"), review: by("IN_REVIEW"), done: by("DONE") };
}

type Seeded = Awaited<ReturnType<typeof seed>>;

async function newIssue(s: Seeded, title = "x") {
  return IssueService.create(s.actor, s.project.id, {
    type: "TASK",
    title,
    priority: "MEDIUM",
    assigneeId: s.lead.id,
  });
}

const row = (id: string) =>
  prisma.issue.findUniqueOrThrow({ where: { id }, select: { status: true, resolvedAt: true, version: true } });

/** The whole table obeys "set exactly when Done", deleted rows included. */
async function invariantHolds(): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ wrong: bigint }[]>`
    SELECT count(*) AS wrong FROM "issues"
    WHERE ("status" = 'DONE') <> ("resolvedAt" IS NOT NULL)
  `;
  return Number(rows[0]!.wrong) === 0;
}

describe("every status writer keeps resolvedAt (04_issues BR-17)", () => {
  it("a transition sets it, a Done → Done move keeps it, leaving Done clears it", async () => {
    const s = await seed("ra");
    const shipped = await WorkflowService.create(s.actor, s.project.id, { name: "Shipped", category: "DONE", color: "emerald" });
    const issue = await newIssue(s);
    expect((await row(issue.id)).resolvedAt).toBeNull();

    let v = (await IssueService.transition(s.actor, issue.id, s.progress.id, issue.version)).version;
    expect((await row(issue.id)).resolvedAt).toBeNull();

    v = (await IssueService.transition(s.actor, issue.id, s.done.id, v)).version;
    const first = (await row(issue.id)).resolvedAt;
    expect(first).toBeInstanceOf(Date);

    v = (await IssueService.transition(s.actor, issue.id, shipped.id, v)).version;
    expect((await row(issue.id)).resolvedAt).toEqual(first);

    v = (await IssueService.transition(s.actor, issue.id, s.review.id, v)).version;
    expect((await row(issue.id)).resolvedAt).toBeNull();

    await IssueService.transition(s.actor, issue.id, s.done.id, v);
    const again = (await row(issue.id)).resolvedAt!;
    // Reopened and finished again: the latest finish.
    expect(again.getTime()).toBeGreaterThan(first!.getTime());
    expect(await invariantHolds()).toBe(true);
  });

  it("a board drag across columns sets and clears it; a drag inside Done leaves it", async () => {
    const s = await seed("rb");
    const issue = await newIssue(s);
    const intoDone = await IssueService.reorder(s.actor, issue.id, {
      statusId: s.done.id,
      beforeId: null,
      afterId: null,
      expectedVersion: issue.version,
    });
    const stamped = (await row(issue.id)).resolvedAt;
    expect(stamped).toBeInstanceOf(Date);

    // Reordered within the Done column: no status in the write at all.
    const within = await IssueService.reorder(s.actor, issue.id, {
      beforeId: null,
      afterId: null,
      expectedVersion: intoDone.version,
    });
    expect((await row(issue.id)).resolvedAt).toEqual(stamped);

    await IssueService.reorder(s.actor, issue.id, {
      statusId: s.todo.id,
      beforeId: null,
      afterId: null,
      expectedVersion: within.version,
    });
    expect((await row(issue.id)).resolvedAt).toBeNull();
    expect(await invariantHolds()).toBe(true);
  });

  it("bulk edit sets it on the issues it finishes and clears it on the ones it reopens", async () => {
    const s = await seed("rc");
    const a = await newIssue(s, "a");
    const b = await newIssue(s, "b");
    await BulkEditService.apply(s.actor, { issueIds: [a.id, b.id], changes: { statusId: s.done.id } });
    expect((await row(a.id)).resolvedAt).toBeInstanceOf(Date);
    expect((await row(b.id)).resolvedAt).toBeInstanceOf(Date);

    await BulkEditService.apply(s.actor, { issueIds: [a.id], changes: { statusId: s.progress.id } });
    expect((await row(a.id)).resolvedAt).toBeNull();
    expect(await invariantHolds()).toBe(true);
  });

  it("an issue created straight into a Done default status is resolved at creation", async () => {
    const s = await seed("rd");
    await WorkflowService.update(s.actor, s.project.id, s.done.id, { isDefault: true });
    const issue = await newIssue(s);
    const after = await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } });
    expect(after.status).toBe("DONE");
    // Stamped by the same create (the database clock writes createdAt).
    expect(Math.abs(after.resolvedAt!.getTime() - after.createdAt.getTime())).toBeLessThan(1000);
  });

  it("a status category change stamps or clears its issues in the same write, and bumps their version (30_workflow BR-2a)", async () => {
    const s = await seed("re");
    const qa = await WorkflowService.create(s.actor, s.project.id, { name: "QA", category: "IN_REVIEW", color: "violet" });
    const issue = await newIssue(s);
    await IssueService.transition(s.actor, issue.id, qa.id, issue.version);
    const before = await row(issue.id);
    expect(before.resolvedAt).toBeNull();

    await WorkflowService.update(s.actor, s.project.id, qa.id, { category: "DONE" });
    const done = await row(issue.id);
    expect(done.status).toBe("DONE");
    expect(done.resolvedAt).toBeInstanceOf(Date);
    expect(done.version).toBe(before.version + 1);

    // A rename alone touches no issue.
    await WorkflowService.update(s.actor, s.project.id, qa.id, { name: "Verified" });
    expect((await row(issue.id)).version).toBe(done.version);

    await WorkflowService.update(s.actor, s.project.id, qa.id, { category: "IN_PROGRESS" });
    const reopened = await row(issue.id);
    expect(reopened.status).toBe("IN_PROGRESS");
    expect(reopened.resolvedAt).toBeNull();
    expect(reopened.version).toBe(done.version + 1);
    expect(await invariantHolds()).toBe(true);
  });

  it("a status delete that moves its issues to another Done status keeps their resolution date", async () => {
    const s = await seed("rf");
    const shipped = await WorkflowService.create(s.actor, s.project.id, { name: "Shipped", category: "DONE", color: "emerald" });
    const issue = await newIssue(s);
    await IssueService.transition(s.actor, issue.id, shipped.id, issue.version);
    const stamped = (await row(issue.id)).resolvedAt;
    expect(stamped).toBeInstanceOf(Date);

    await WorkflowService.remove(s.actor, s.project.id, shipped.id, { replacementId: s.done.id });
    const after = await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } });
    expect(after.statusId).toBe(s.done.id);
    expect(after.resolvedAt).toEqual(stamped);
    expect(await invariantHolds()).toBe(true);
  });
});

describe("the completed filter and Home's Completed card (04_issues BR-18, 02_home BR-10)", () => {
  async function resolvedOn(s: Seeded, title: string, at: Date) {
    const issue = await newIssue(s, title);
    await IssueService.transition(s.actor, issue.id, s.done.id, issue.version);
    await prisma.issue.update({ where: { id: issue.id }, data: { resolvedAt: at } });
    return issue;
  }

  it("lists exactly the issues resolved on those days, both ends included", async () => {
    const s = await seed("rg");
    await resolvedOn(s, "first day", new Date("2026-12-21T00:00:00Z"));
    await resolvedOn(s, "last day", new Date("2026-12-27T23:59:59Z"));
    await resolvedOn(s, "the day before", new Date("2026-12-20T23:59:59Z"));
    await resolvedOn(s, "the day after", new Date("2026-12-28T00:00:00Z"));
    await newIssue(s, "open");

    const filter = parseIssueFilter(new URLSearchParams("completedFrom=2026-12-21&completedTo=2026-12-27"));
    const result = await SavedViewService.queryIssues(s.actor, filter);
    expect(result.items.map((i) => i.title).sort()).toEqual(["first day", "last day"]);
    expect(result.totalCount).toBe(2);
  });

  it("Home's count and the list its card opens agree, for every period", async () => {
    const s = await seed("rh");
    const now = new Date();
    const today = toDayString(now);
    // Finished today, then reopened and finished again: once.
    const twice = await newIssue(s, "finished twice");
    let v = (await IssueService.transition(s.actor, twice.id, s.done.id, twice.version)).version;
    v = (await IssueService.transition(s.actor, twice.id, s.review.id, v)).version;
    await IssueService.transition(s.actor, twice.id, s.done.id, v);
    // Finished today and reopened: not done, so not counted.
    const reopened = await newIssue(s, "reopened");
    v = (await IssueService.transition(s.actor, reopened.id, s.done.id, reopened.version)).version;
    await IssueService.transition(s.actor, reopened.id, s.progress.id, v);
    // Finished 20 days ago: in the 30-day window only.
    await resolvedOn(s, "three weeks ago", new Date(now.getTime() - 20 * 86_400_000));
    // Somebody else's finished work: never mine.
    const other = await prisma.user.create({
      data: { organizationId: s.org.id, email: `other-rh@x.com`, name: "Other" },
    });
    await prisma.projectMember.create({ data: { projectId: s.project.id, userId: other.id, role: "MEMBER" } });
    const theirs = await newIssue(s, "theirs");
    await IssueService.transition(s.actor, theirs.id, s.done.id, theirs.version);
    await prisma.issue.update({ where: { id: theirs.id }, data: { assigneeId: other.id } });

    const ids = await HomeService.memberProjectIds(s.actor);
    for (const period of ["week", "30d"] as const) {
      const summary = await HomeService.summary(s.actor, ids, period);
      expect(summary.completedTo).toBe(today);
      // The card's own link, as summary-section builds it.
      const q = new URLSearchParams({
        assigneeId: s.actor.userId,
        completedFrom: summary.completedFrom,
        completedTo: summary.completedTo,
      });
      const list = await SavedViewService.queryIssues(s.actor, parseIssueFilter(q));
      expect(list.totalCount, period).toBe(summary.completed);
      expect(summary.completedByDay.reduce((a, b) => a + b, 0), period).toBe(summary.completed);
    }
    expect((await HomeService.summary(s.actor, ids, "30d")).completed).toBe(2);
    const titles = (
      await SavedViewService.queryIssues(
        s.actor,
        parseIssueFilter(new URLSearchParams({ assigneeId: s.actor.userId, completedFrom: today, completedTo: today })),
      )
    ).items.map((i) => i.title);
    expect(titles).toEqual(["finished twice"]);
  });
});

describe("the migration's backfill (ADR-0088 §5)", () => {
  // The statement exactly as the migration runs it, re-run over fixtures.
  const backfill = (() => {
    const sql = readFileSync(
      path.resolve(__dirname, "../../../prisma/migrations/20261227120000_issue_resolved_at/migration.sql"),
      "utf8",
    );
    // Comments inside it hold semicolons, so cut at the statement's own end.
    const start = sql.indexOf("WITH moves AS");
    return sql.slice(start, sql.lastIndexOf(";", sql.indexOf("CREATE INDEX")));
  })();

  it("takes the last move into Done, ignores Done → Done and names, and falls back sensibly", async () => {
    const s = await seed("ri");
    const mk = async (title: string, status: "DONE" | "TODO") => {
      const issue = await newIssue(s, title);
      await prisma.issue.update({
        where: { id: issue.id },
        data: { status, statusId: status === "DONE" ? s.done.id : s.todo.id, resolvedAt: null },
      });
      return prisma.issue.findUniqueOrThrow({ where: { id: issue.id } });
    };
    const shipped = await mk("moved on to Shipped", "DONE");
    const redone = await mk("reopened and redone", "DONE");
    const recategorised = await mk("its status became Done", "DONE");
    const legacy = await mk("old history shape", "DONE");
    const silent = await mk("no history", "DONE");
    const open = await mk("open again", "TODO");

    const cat = (category: string, name = category) => ({ status: name, category });
    const log = (entityId: string, at: string, beforeData: object, afterData: object) => ({
      organizationId: s.org.id,
      action: "ISSUE_STATUS_CHANGED",
      entityType: "Issue",
      entityId,
      beforeData,
      afterData,
      createdAt: new Date(at),
    });
    await prisma.auditLog.createMany({
      data: [
        log(shipped.id, "2026-11-20T10:00:00Z", cat("TODO"), cat("IN_REVIEW", "DONE")), // named DONE, isn't
        log(shipped.id, "2026-12-01T10:00:00Z", cat("IN_REVIEW"), cat("DONE")),
        log(shipped.id, "2026-12-20T10:00:00Z", cat("DONE"), cat("DONE", "Shipped")),
        log(redone.id, "2026-12-01T10:00:00Z", cat("TODO"), cat("DONE")),
        log(redone.id, "2026-12-05T10:00:00Z", cat("DONE"), cat("IN_REVIEW")),
        log(redone.id, "2026-12-10T10:00:00Z", cat("IN_REVIEW"), cat("DONE")),
        log(recategorised.id, "2026-12-12T10:00:00Z", cat("TODO"), cat("IN_REVIEW", "QA")),
        log(legacy.id, "2026-11-01T10:00:00Z", { status: "IN_PROGRESS" }, { status: "DONE" }),
        log(open.id, "2026-12-01T10:00:00Z", cat("TODO"), cat("DONE")),
        log(open.id, "2026-12-02T10:00:00Z", cat("DONE"), cat("TODO")),
      ],
    });

    await prisma.$executeRawUnsafe(backfill);

    const at = async (id: string) => (await prisma.issue.findUniqueOrThrow({ where: { id } })).resolvedAt?.toISOString() ?? null;
    expect(await at(shipped.id)).toBe("2026-12-01T10:00:00.000Z");
    expect(await at(redone.id)).toBe("2026-12-10T10:00:00.000Z");
    expect(await at(recategorised.id)).toBe("2026-12-12T10:00:00.000Z");
    expect(await at(legacy.id)).toBe("2026-11-01T10:00:00.000Z");
    expect(await at(silent.id)).toBe(silent.createdAt.toISOString());
    expect(await at(open.id)).toBeNull();
    expect(await invariantHolds()).toBe(true);
  });
});

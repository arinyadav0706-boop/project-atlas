import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { SearchService } from "@/features/search/services/search.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { RecentItemService } from "@/features/home/services/recent-item.service";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres FTS (12_search.md, ADR-0021). Proves the
// tsvector/GIN read path: prefix matching, ts_rank ordering, issue-key boost,
// org scope (F-1), and soft-delete exclusion. Exercises SearchService end to
// end (service → SearchRepository → $queryRaw against the migrated indexes).

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({
    data: { name: `Org ${tag}`, domain: `${tag}.example.com` },
  });
  const user = await prisma.user.create({
    data: { organizationId: org.id, email: `${tag}@x.com`, name: `U ${tag}` },
  });
  const project = await createProjectWithStatuses({
    data: {
      organizationId: org.id,
      key: tag.toUpperCase().slice(0, 8),
      name: `P ${tag}`,
      createdBy: user.id,
    },
  });
  const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, project, user, actor };
}

async function makeIssue(
  projectId: string,
  reporterId: string,
  data: { key: string; title: string; description?: string },
) {
  return prisma.issue.create({
    data: {
      projectId,
      key: data.key,
      type: "TASK",
      title: data.title,
      description: data.description ?? null,
      status: "TODO",
      statusId: await statusFor(projectId),
      priority: "MEDIUM",
      reporterId,
      rank: `r-${data.key}`,
    },
    select: { id: true },
  });
}

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Search integration (Postgres FTS)", () => {
  it("matches issue title/description and ranks the stronger match first", async () => {
    const { project, user, actor } = await seed("s1");
    await makeIssue(project.id, user.id, {
      key: "S1-1",
      title: "Fix login redirect bug",
      description: "Redirect loop after login",
    });
    await makeIssue(project.id, user.id, {
      key: "S1-2",
      title: "Unrelated dashboard tweak",
      description: "Nothing to do with auth",
    });

    const result = await SearchService.search(actor, "login redirect");
    expect(result.issues.map((i) => i.key)).toContain("S1-1");
    expect(result.issues[0]?.key).toBe("S1-1");
    expect(result.issues.some((i) => i.key === "S1-2")).toBe(false);
  });

  it("supports prefix ('as you type') matching (BR-2)", async () => {
    const { project, user, actor } = await seed("s2");
    await makeIssue(project.id, user.id, { key: "S2-1", title: "Authentication service" });

    const result = await SearchService.search(actor, "authen");
    expect(result.issues.map((i) => i.key)).toContain("S2-1");
  });

  it("boosts an exact issue-key match above body matches (BR-3)", async () => {
    const { project, user, actor } = await seed("s3");
    // A body-only match plus an issue whose KEY contains the query token.
    await makeIssue(project.id, user.id, { key: "S3-1", title: "mentions api in body", description: "api api" });
    const keyed = await makeIssue(project.id, user.id, { key: "API-1", title: "Totally different title" });

    const result = await SearchService.search(actor, "API-1");
    expect(result.issues[0]?.id).toBe(keyed.id);
  });

  it("finds projects by name and key", async () => {
    const { project, actor } = await seed("proj");
    const result = await SearchService.search(actor, "proj");
    expect(result.projects.some((p) => p.id === project.id)).toBe(true);
  });

  it("never returns another organization's matches (F-1)", async () => {
    const a = await seed("orga");
    const b = await seed("orgb");
    await makeIssue(a.project.id, a.user.id, { key: "ORGA-1", title: "Shared keyword payments" });
    await makeIssue(b.project.id, b.user.id, { key: "ORGB-1", title: "Shared keyword payments" });

    const result = await SearchService.search(b.actor, "payments");
    expect(result.issues.map((i) => i.key)).toEqual(["ORGB-1"]);
  });

  it("excludes soft-deleted issues and projects (BR-4)", async () => {
    const { project, user, actor } = await seed("del");
    const gone = await makeIssue(project.id, user.id, { key: "DEL-1", title: "deletable widget" });
    await prisma.issue.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });

    const issueResult = await SearchService.search(actor, "deletable");
    expect(issueResult.issues).toHaveLength(0);

    await prisma.project.update({ where: { id: project.id }, data: { deletedAt: new Date() } });
    const projectResult = await SearchService.search(actor, "P del");
    expect(projectResult.projects).toHaveLength(0);
  });

  it("returns empty for a too-short query without error (BR-5)", async () => {
    const { actor } = await seed("short");
    const result = await SearchService.search(actor, "a");
    expect(result).toEqual({ issues: [], projects: [], people: [], counts: { issues: 0, projects: 0, people: 0 } });
  });

  it("does not throw on punctuation-only input", async () => {
    const { actor } = await seed("punc");
    const result = await SearchService.search(actor, "--");
    expect(result.issues).toEqual([]);
    expect(result.projects).toEqual([]);
  });
});

describe("Stitch 03 palette data (ADR-0077)", () => {
  it("carries the preview's fields, and searching records no recent item (BR-8)", async () => {
    const { project, user, actor } = await seed("pv");
    const sprint = await prisma.sprint.create({
      data: { projectId: project.id, name: "Sprint 24", createdBy: user.id },
    });
    const issue = await makeIssue(project.id, user.id, {
      key: "PV-1",
      title: "Preview login flow",
      description: "After **SSO** the user lands on home.",
    });
    await prisma.issue.update({
      where: { id: issue.id },
      data: { assigneeId: user.id, sprintId: sprint.id, storyPoints: 5, dueDate: new Date("2026-11-17T00:00:00Z") },
    });

    const result = await SearchService.search(actor, "preview");
    expect(result.issues[0]).toMatchObject({
      key: "PV-1",
      type: "TASK",
      statusCategory: "TODO",
      priority: "MEDIUM",
      storyPoints: 5,
      dueDate: "2026-11-17",
      sprintName: "Sprint 24",
      projectName: "P pv",
      assignee: { id: user.id, name: "U pv" },
      descriptionExcerpt: "After SSO the user lands on home.",
    });
    expect(typeof result.issues[0]!.statusName).toBe("string");
    expect(await prisma.recentItem.count({ where: { userId: user.id } })).toBe(0);
  });

  it("counts every match up to the cap while listing five (BR-6, BR-7)", async () => {
    const { project, user, actor } = await seed("cnt");
    for (let n = 1; n <= 7; n++) {
      await makeIssue(project.id, user.id, { key: `CNT-${n}`, title: `Countable widget ${n}` });
    }
    const result = await SearchService.search(actor, "countable");
    expect(result.issues).toHaveLength(5);
    expect(result.counts.issues).toBe(7);
  });

  it("stars and open counts on projects", async () => {
    const { project, user, actor } = await seed("star");
    await makeIssue(project.id, user.id, { key: "STAR-1", title: "one" });
    await prisma.favorite.create({ data: { userId: user.id, entityType: "PROJECT", entityId: project.id } });
    const result = await SearchService.search(actor, "P star");
    expect(result.projects[0]).toMatchObject({ id: project.id, starred: true, openIssues: 1 });
  });

  it("shows people who share a project, and everyone to an admin (BR-9)", async () => {
    const { org, project, user, actor } = await seed("ppl");
    const mate = await prisma.user.create({
      data: { organizationId: org.id, email: "mate@ppl.example.com", name: "Zelda Mate" },
    });
    const stranger = await prisma.user.create({
      data: { organizationId: org.id, email: "far@ppl.example.com", name: "Zelda Far" },
    });
    await prisma.projectMember.createMany({
      data: [
        { projectId: project.id, userId: user.id, role: "MEMBER", createdBy: user.id },
        { projectId: project.id, userId: mate.id, role: "MEMBER", createdBy: user.id },
      ],
    });

    const asMember = await SearchService.search(actor, "zelda");
    expect(asMember.people.map((p) => p.id)).toEqual([mate.id]);
    expect(asMember.counts.people).toBe(1);

    const asAdmin = await SearchService.search({ ...actor, orgRole: "ADMIN" }, "zelda");
    expect(asAdmin.people.map((p) => p.id).sort()).toEqual([mate.id, stranger.id].sort());
    expect(asAdmin.people[0]!.href).toMatch(/^\/issues\?assigneeId=/);
  });

  it("recent lists the newest first and skips deleted ones (BR-10)", async () => {
    const { project, user, actor } = await seed("rec");
    const a = await makeIssue(project.id, user.id, { key: "REC-1", title: "older" });
    const b = await makeIssue(project.id, user.id, { key: "REC-2", title: "gone" });
    const c = await makeIssue(project.id, user.id, { key: "REC-3", title: "newest" });
    await prisma.issue.update({ where: { id: b.id }, data: { deletedAt: new Date() } });
    const at = (m: number) => new Date(Date.UTC(2026, 11, 16, 10, m));
    await prisma.recentItem.createMany({
      data: [
        { userId: user.id, entityType: "ISSUE", entityId: a.id, interactionType: "VIEWED", lastInteractedAt: at(1) },
        { userId: user.id, entityType: "ISSUE", entityId: b.id, interactionType: "VIEWED", lastInteractedAt: at(2) },
        { userId: user.id, entityType: "PROJECT", entityId: project.id, interactionType: "VIEWED", lastInteractedAt: at(3) },
        { userId: user.id, entityType: "ISSUE", entityId: c.id, interactionType: "VIEWED", lastInteractedAt: at(4) },
      ],
    });
    const { items } = await SearchService.recent(actor);
    expect(items.map((i) => (i.kind === "issue" ? i.key : i.key))).toEqual(["REC-3", project.key, "REC-1"]);
  });
});

describe("opening the issue page (12_search BR-10, 02_home BR-5)", () => {
  it("counts the project as opened, and the issue still leads Recent", async () => {
    const { project, user, actor } = await seed("page");
    const issue = await makeIssue(project.id, user.id, { key: "PAGE-1", title: "Open me" });
    // A project page opened earlier, then the issue page — repeated, because
    // two writes in the same millisecond were the original failure.
    for (let i = 0; i < 5; i++) {
      await RecentItemService.recordProjectVisit(actor, project.id);
      await IssueService.get(actor, issue.id, { asPage: true });
      const { items } = await SearchService.recent(actor);
      expect(items.map((item) => item.kind)).toEqual(["issue", "project"]);
      expect(items[0]).toMatchObject({ id: issue.id });
    }
  });

  it("records only the issue when read through the API", async () => {
    const { project, user, actor } = await seed("api");
    const issue = await makeIssue(project.id, user.id, { key: "API-1", title: "Read me" });
    await IssueService.get(actor, issue.id);
    const rows = await prisma.recentItem.findMany({ where: { userId: user.id } });
    expect(rows.map((row) => row.entityType)).toEqual(["ISSUE"]);
  });
});

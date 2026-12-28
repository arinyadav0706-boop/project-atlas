import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { createProjectWithStatuses } from "./helpers/workflow";

// PERF-6: createWithKey assembles its row from the insert plus only the
// relations whose ids are set. It must still be exactly what findDetail reads.

beforeEach(() => prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE'));
afterAll(() => prisma.$disconnect());

async function seed() {
  const org = await prisma.organization.create({ data: { name: "cs", domain: "cs.example.com" } });
  const reporter = await prisma.user.create({
    data: { organizationId: org.id, email: "rep@cs.example.com", name: "Reporter", avatarUrl: "https://x/r.png" },
  });
  const assignee = await prisma.user.create({
    data: { organizationId: org.id, email: "asg@cs.example.com", name: "Assignee" },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: "CS", name: "cs", createdBy: reporter.id },
  });
  const sprint = await prisma.sprint.create({
    data: { projectId: project.id, name: "Sprint 1", createdBy: reporter.id },
  });
  return { reporter, assignee, project, sprint };
}

const base = (projectId: string, reporterId: string) => ({
  projectId,
  type: "TASK" as const,
  title: "A task",
  description: null,
  priority: "MEDIUM" as const,
  assigneeId: null,
  reporterId,
  epicId: null,
  storyPoints: null,
  dueDate: null,
  estimateMinutes: null,
  creatorId: reporterId,
});

describe("createWithKey returns the detail row (PERF-6)", () => {
  it("with no relations set", async () => {
    const s = await seed();
    const created = await IssueRepository.createWithKey(base(s.project.id, s.reporter.id));
    expect(created.assignee).toBeNull();
    expect(created.reporter).toEqual({ id: s.reporter.id, name: "Reporter", avatarUrl: "https://x/r.png" });
    expect(created).toEqual(await IssueRepository.findDetail(created.id));
  });

  it("with assignee, epic, sprint, and a subtask's parent", async () => {
    const s = await seed();
    const epic = await IssueRepository.createWithKey({ ...base(s.project.id, s.reporter.id), type: "EPIC", title: "Epic" });
    const story = await IssueRepository.createWithKey({
      ...base(s.project.id, s.reporter.id),
      type: "STORY",
      assigneeId: s.assignee.id,
      epicId: epic.id,
      sprintId: s.sprint.id,
    });
    expect(story.epic).toEqual({ id: epic.id, key: epic.key, title: "Epic" });
    expect(story.sprint).toMatchObject({ id: s.sprint.id, name: "Sprint 1" });
    expect(story.assignee).toMatchObject({ id: s.assignee.id, name: "Assignee" });
    expect(story).toEqual(await IssueRepository.findDetail(story.id));

    const subtask = await IssueRepository.createWithKey({
      ...base(s.project.id, s.reporter.id),
      type: "SUBTASK",
      parentId: story.id,
      sprintId: s.sprint.id,
      // The reporter assigned to their own subtask: one person, one row.
      assigneeId: s.reporter.id,
    });
    expect(subtask.parent).toMatchObject({ id: story.id, key: story.key, type: "STORY" });
    expect(subtask.assignee).toEqual(subtask.reporter);
    expect(subtask).toEqual(await IssueRepository.findDetail(subtask.id));
  });
});

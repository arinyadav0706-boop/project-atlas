import { beforeEach, describe, expect, it, vi } from "vitest";

// The query shapes behind BR-16 and BR-17. The real-Postgres behaviour is in
// src/tests/integration/code-integration.integration.test.ts; this pins the
// two clauses that are easy to get subtly wrong — the keyset tiebreak and the
// repository scope on a pipeline update.

vi.mock("@/shared/lib/db", () => ({
  prisma: {
    codeLink: { findMany: vi.fn(), updateMany: vi.fn(), groupBy: vi.fn() },
  },
}));

import { prisma } from "@/shared/lib/db";
import { CodeIntegrationRepository } from "./code-integration.repository";

const codeLink = vi.mocked(prisma.codeLink);

beforeEach(() => {
  vi.resetAllMocks();
  codeLink.findMany.mockResolvedValue([] as never);
  codeLink.updateMany.mockResolvedValue({ count: 0 } as never);
  codeLink.groupBy.mockResolvedValue([] as never);
});

const NEWEST_FIRST = [{ occurredAt: "desc" }, { id: "desc" }];

describe("pageForIssue", () => {
  it("orders by occurredAt then id, and resumes after BOTH halves of the cursor", async () => {
    const at = new Date("2026-12-01T10:00:00Z");
    await CodeIntegrationRepository.pageForIssue(
      "issue-1",
      { after: { occurredAt: at, id: "c2" } },
      11,
    );

    const args = codeLink.findMany.mock.calls[0]![0]!;
    expect(args.orderBy).toEqual(NEWEST_FIRST);
    expect(args.take).toBe(11);
    // A row with the same occurredAt and a smaller id is still to come — that
    // second branch is what stops a push's identically-stamped commits being
    // skipped at a page boundary.
    expect(args.where).toEqual({
      AND: [
        { issueId: "issue-1" },
        { OR: [{ occurredAt: { lt: at } }, { occurredAt: at, id: { lt: "c2" } }] },
      ],
    });
  });

  it("filters by kind, repository and a case-insensitive search on title or external id", async () => {
    await CodeIntegrationRepository.pageForIssue(
      "issue-1",
      { kind: "COMMIT", repository: "team/web", q: "ABC" },
      11,
    );
    expect(codeLink.findMany.mock.calls[0]![0]!.where).toEqual({
      AND: [
        { issueId: "issue-1" },
        { kind: "COMMIT" },
        { repository: "team/web" },
        {
          OR: [
            { title: { contains: "ABC", mode: "insensitive" } },
            { externalId: { contains: "ABC", mode: "insensitive" } },
          ],
        },
      ],
    });
  });
});

describe("summary reads", () => {
  it("counts every kind in one groupBy", async () => {
    await CodeIntegrationRepository.countByKindForIssue("issue-1");
    expect(codeLink.groupBy).toHaveBeenCalledTimes(1);
    expect(codeLink.groupBy.mock.calls[0]![0]).toMatchObject({
      by: ["kind"],
      where: { issueId: "issue-1" },
    });
  });

  it("takes the newest N of a kind with the same total order as the page", async () => {
    await CodeIntegrationRepository.newestForIssue("issue-1", "MERGE_REQUEST", 2);
    expect(codeLink.findMany.mock.calls[0]![0]).toMatchObject({
      where: { issueId: "issue-1", kind: "MERGE_REQUEST" },
      orderBy: NEWEST_FIRST,
      take: 2,
    });
  });

  it("lists distinct repositories, narrowed by kind when given", async () => {
    codeLink.groupBy.mockResolvedValue([
      { repository: "a" },
      { repository: "b" },
    ] as never);
    expect(
      await CodeIntegrationRepository.repositoriesForIssue("issue-1", "BRANCH"),
    ).toEqual(["a", "b"]);
    expect(codeLink.groupBy.mock.calls[0]![0]).toMatchObject({
      by: ["repository"],
      where: { issueId: "issue-1", kind: "BRANCH" },
    });
  });
});

describe("setPipelineStatus (BR-17)", () => {
  it("updates the branch, the named merge requests and the commit, in one connection and repository", async () => {
    await CodeIntegrationRepository.setPipelineStatus(
      "conn-1",
      "team/service",
      { ref: "feature/VWP-1", sha: "abc123", mergeRequestIds: ["42", "43"] },
      "success",
    );
    expect(codeLink.updateMany).toHaveBeenCalledWith({
      where: {
        connectionId: "conn-1",
        repository: "team/service",
        OR: [
          { kind: "BRANCH", externalId: "feature/VWP-1" },
          { kind: "MERGE_REQUEST", externalId: { in: ["42", "43"] } },
          { kind: "COMMIT", externalId: "abc123" },
        ],
      },
      data: { pipelineStatus: "success" },
    });
  });

  it("touches only the branch when the event names nothing else", async () => {
    await CodeIntegrationRepository.setPipelineStatus(
      "conn-1",
      "team/service",
      { ref: "main", mergeRequestIds: [] },
      "running",
    );
    expect(codeLink.updateMany.mock.calls[0]![0]!.where).toEqual({
      connectionId: "conn-1",
      repository: "team/service",
      OR: [{ kind: "BRANCH", externalId: "main" }],
    });
  });
});

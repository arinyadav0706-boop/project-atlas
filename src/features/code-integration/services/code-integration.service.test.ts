import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

// The read side of the Development panel (34_code_integration BR-16, BR-18)
// and where a pipeline result lands (BR-17). The repository is mocked; the
// visibility check is the REAL IssueService.assertVisible over a mocked issue
// repository, so "doesn't touch recently viewed" is proven, not assumed.

vi.mock("@/features/code-integration/repositories/code-integration.repository", () => ({
  CodeIntegrationRepository: {
    listForIssue: vi.fn(),
    pageForIssue: vi.fn(),
    repositoriesForIssue: vi.fn(),
    countByKindForIssue: vi.fn(),
    newestForIssue: vi.fn(),
    findForWebhook: vi.fn(),
    touch: vi.fn(),
    setPipelineStatus: vi.fn(),
  },
}));
vi.mock("@/features/issues/repositories/issue.repository", () => ({
  DEFAULT_PAGE_SIZE: 50,
  MAX_PAGE_SIZE: 100,
  IssueRepository: { findProjectId: vi.fn(), findDetail: vi.fn() },
}));
vi.mock("@/features/projects/services/project.service", () => ({
  ProjectService: { getContext: vi.fn(), getMemberRole: vi.fn() },
}));
vi.mock("@/features/home/services/recent-item.service", () => ({
  RecentItemService: { record: vi.fn() },
}));

import { CodeIntegrationRepository } from "@/features/code-integration/repositories/code-integration.repository";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import { RecentItemService } from "@/features/home/services/recent-item.service";
import {
  CodeIntegrationService,
  decodeLinkCursor,
  encodeLinkCursor,
} from "./code-integration.service";
import { codeLinkPageQuerySchema } from "@/features/code-integration/validation/code-integration.schemas";
import { NotFoundError, ValidationError } from "@/shared/lib/errors";

const repo = vi.mocked(CodeIntegrationRepository);
const issues = vi.mocked(IssueRepository);
const projects = vi.mocked(ProjectService);
const recent = vi.mocked(RecentItemService);

const actor: Actor = { userId: "u1", orgRole: "MEMBER", organizationId: "org-1" };

type Kind = "MERGE_REQUEST" | "BRANCH" | "COMMIT";
type Row = Awaited<ReturnType<typeof CodeIntegrationRepository.listForIssue>>[number];

const row = (id: string, kind: Kind, at: string, over: Partial<Row> = {}): Row => ({
  id,
  issueId: "issue-1",
  provider: "GITLAB",
  kind,
  externalId: id,
  title: `title ${id}`,
  url: `https://g/${id}`,
  state: kind === "MERGE_REQUEST" ? "OPEN" : "NONE",
  authorName: null,
  repository: "team/service",
  pipelineStatus: null,
  occurredAt: new Date(at),
  ...over,
});

const page = (query: Record<string, string> = {}) =>
  CodeIntegrationService.pageForIssue(
    actor,
    "issue-1",
    codeLinkPageQuerySchema.parse(query),
  );

beforeEach(() => {
  vi.resetAllMocks();
  issues.findProjectId.mockResolvedValue({ projectId: "p1" } as never);
  projects.getContext.mockResolvedValue({ id: "p1", organizationId: "org-1" } as never);
  projects.getMemberRole.mockResolvedValue("MEMBER" as never);
  repo.repositoriesForIssue.mockResolvedValue(["team/service"]);
});

describe("visibility (BR-13, BR-18)", () => {
  it("checks the issue is visible without recording a view", async () => {
    repo.listForIssue.mockResolvedValue([]);
    await CodeIntegrationService.linksForIssue(actor, "issue-1");
    repo.countByKindForIssue.mockResolvedValue([] as never);
    repo.newestForIssue.mockResolvedValue([]);
    await CodeIntegrationService.summaryForIssue(actor, "issue-1");
    repo.pageForIssue.mockResolvedValue([]);
    await page({ limit: "10" });

    expect(issues.findProjectId).toHaveBeenCalledTimes(3);
    expect(issues.findDetail).not.toHaveBeenCalled();
    expect(recent.record).not.toHaveBeenCalled();
  });

  it("refuses an issue in another organization before reading any link", async () => {
    projects.getContext.mockResolvedValue({ id: "p1", organizationId: "org-2" } as never);
    await expect(
      CodeIntegrationService.linksForIssue(actor, "issue-1"),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      CodeIntegrationService.summaryForIssue(actor, "issue-1"),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(page()).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.listForIssue).not.toHaveBeenCalled();
    expect(repo.newestForIssue).not.toHaveBeenCalled();
    expect(repo.pageForIssue).not.toHaveBeenCalled();
  });

  it("a missing issue is 404", async () => {
    issues.findProjectId.mockResolvedValue(null as never);
    await expect(
      CodeIntegrationService.linksForIssue(actor, "nope"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("the bare list (kept for existing callers)", () => {
  it("is every link as an array of DTOs, newest first as the repository returns them", async () => {
    repo.listForIssue.mockResolvedValue([
      row("b", "BRANCH", "2026-12-02T00:00:00Z"),
      row("a", "COMMIT", "2026-12-01T00:00:00Z"),
    ]);
    const links = await CodeIntegrationService.linksForIssue(actor, "issue-1");
    expect(Array.isArray(links)).toBe(true);
    expect(links.map((l) => l.id)).toEqual(["b", "a"]);
    expect(links[0]).toEqual({
      id: "b",
      kind: "BRANCH",
      externalId: "b",
      title: "title b",
      url: "https://g/b",
      state: "NONE",
      authorName: null,
      repository: "team/service",
      pipelineStatus: null,
      occurredAt: "2026-12-02T00:00:00.000Z",
    });
  });
});

describe("the summary (BR-16)", () => {
  it("returns counts per kind and asks for exactly 2 MRs, 1 branch, 3 commits", async () => {
    repo.countByKindForIssue.mockResolvedValue([
      { kind: "COMMIT", _count: { _all: 400 } },
      { kind: "MERGE_REQUEST", _count: { _all: 3 } },
    ] as never);
    repo.newestForIssue.mockImplementation(
      (_issueId, kind, take) =>
        Promise.resolve(
          Array.from({ length: take }, (_, i) =>
            row(`${kind}-${i}`, kind, `2026-12-0${9 - i}T00:00:00Z`),
          ),
        ) as never,
    );

    const summary = await CodeIntegrationService.summaryForIssue(actor, "issue-1");

    expect(summary.counts).toEqual({ MERGE_REQUEST: 3, BRANCH: 0, COMMIT: 400 });
    expect(repo.countByKindForIssue).toHaveBeenCalledTimes(1);
    expect(repo.newestForIssue.mock.calls.map(([, kind, take]) => [kind, take])).toEqual([
      ["MERGE_REQUEST", 2],
      ["BRANCH", 1],
      ["COMMIT", 3],
    ]);
    expect(summary.mergeRequests.map((l) => l.id)).toEqual([
      "MERGE_REQUEST-0",
      "MERGE_REQUEST-1",
    ]);
    expect(summary.branches).toHaveLength(1);
    expect(summary.commits.map((l) => l.id)).toEqual([
      "COMMIT-0",
      "COMMIT-1",
      "COMMIT-2",
    ]);
  });

  it("an issue with no links is all zeros and empty lists", async () => {
    repo.countByKindForIssue.mockResolvedValue([] as never);
    repo.newestForIssue.mockResolvedValue([]);
    expect(await CodeIntegrationService.summaryForIssue(actor, "issue-1")).toEqual({
      counts: { MERGE_REQUEST: 0, BRANCH: 0, COMMIT: 0 },
      mergeRequests: [],
      branches: [],
      commits: [],
    });
  });
});

describe("the paged list (BR-16)", () => {
  it("defaults to 10 a page and asks for one extra row to detect a next page", async () => {
    repo.pageForIssue.mockResolvedValue([]);
    await page({ kind: "COMMIT" });
    expect(repo.pageForIssue).toHaveBeenCalledWith(
      "issue-1",
      { kind: "COMMIT", q: undefined, repository: undefined, after: undefined },
      11,
    );
  });

  it("passes q (trimmed) and repository through, and narrows repositories by kind only", async () => {
    repo.pageForIssue.mockResolvedValue([]);
    await page({ kind: "MERGE_REQUEST", q: "  login  ", repository: "team/web" });
    expect(repo.pageForIssue).toHaveBeenCalledWith(
      "issue-1",
      { kind: "MERGE_REQUEST", q: "login", repository: "team/web", after: undefined },
      11,
    );
    expect(repo.repositoriesForIssue).toHaveBeenCalledWith("issue-1", "MERGE_REQUEST");
  });

  it("treats a blank search as no search", async () => {
    repo.pageForIssue.mockResolvedValue([]);
    await page({ q: "   " });
    expect(repo.pageForIssue.mock.calls[0]![1].q).toBeUndefined();
  });

  it("returns items, nextCursor and the repository options", async () => {
    // Three rows sharing one occurredAt — what a single push produces.
    const at = "2026-12-01T10:00:00.000Z";
    repo.pageForIssue.mockResolvedValue([
      row("c3", "COMMIT", at),
      row("c2", "COMMIT", at),
      row("c1", "COMMIT", at),
    ]);
    repo.repositoriesForIssue.mockResolvedValue(["team/api", "team/service"]);

    const result = await page({ limit: "2" });

    expect(result.items.map((l) => l.id)).toEqual(["c3", "c2"]);
    expect(result.repositories).toEqual(["team/api", "team/service"]);
    // The cursor carries the last row's id as well as its time, so the next
    // page resumes at c1 rather than skipping every row stamped the same.
    expect(decodeLinkCursor(result.nextCursor!)).toEqual({
      occurredAt: new Date(at),
      id: "c2",
    });
  });

  it("resumes from both halves of the cursor", async () => {
    const cursor = encodeLinkCursor({
      occurredAt: new Date("2026-12-01T10:00:00Z"),
      id: "c2",
    });
    repo.pageForIssue.mockResolvedValue([row("c1", "COMMIT", "2026-12-01T10:00:00Z")]);

    const result = await page({ cursor, limit: "2" });

    expect(repo.pageForIssue.mock.calls[0]![1].after).toEqual({
      occurredAt: new Date("2026-12-01T10:00:00Z"),
      id: "c2",
    });
    expect(result.items.map((l) => l.id)).toEqual(["c1"]);
    expect(result.nextCursor).toBeNull();
  });

  it("refuses a cursor that isn't one of ours as a validation error", async () => {
    for (const bad of [
      "not-a-cursor",
      encodeLinkCursor({ occurredAt: new Date(0), id: "" }),
    ]) {
      await expect(page({ cursor: bad })).rejects.toBeInstanceOf(ValidationError);
    }
    const garbage = Buffer.from(JSON.stringify(["yesterday", "c1"])).toString(
      "base64url",
    );
    await expect(page({ cursor: garbage })).rejects.toBeInstanceOf(ValidationError);
    expect(repo.pageForIssue).not.toHaveBeenCalled();
  });
});

describe("the page query schema", () => {
  it.each([
    [{ limit: "0" }],
    [{ limit: "51" }],
    [{ limit: "2.5" }],
    [{ kind: "PIPELINE" }],
    [{ q: "x".repeat(201) }],
  ])("rejects %j", (query) => {
    expect(codeLinkPageQuerySchema.safeParse(query).success).toBe(false);
  });

  it("accepts 50, and a 200-character search once trimmed", () => {
    expect(codeLinkPageQuerySchema.parse({ limit: "50" }).limit).toBe(50);
    expect(codeLinkPageQuerySchema.parse({ q: ` ${"x".repeat(200)} ` }).q).toHaveLength(
      200,
    );
  });
});

describe("pipeline results (BR-17)", () => {
  const connection = {
    id: "conn-1",
    organizationId: "org-1",
    provider: "GITLAB",
    baseUrl: "https://gitlab.example.com",
    secret: "s3cret",
    active: true,
  };

  it("hands the ref, sha and merge request ids to one repository-scoped update", async () => {
    repo.findForWebhook.mockResolvedValue(connection as never);
    repo.touch.mockResolvedValue({ count: 1 } as never);
    repo.setPipelineStatus.mockResolvedValue({ count: 3 } as never);

    const outcome = await CodeIntegrationService.ingest({
      connectionId: "conn-1",
      headers: new Headers({ "x-gitlab-token": "s3cret" }),
      rawBody: JSON.stringify({
        object_kind: "pipeline",
        project: {
          path_with_namespace: "team/service",
          web_url: "https://g/team/service",
        },
        merge_request: { iid: 42 },
        object_attributes: {
          id: 9,
          ref: "feature/VWP-1",
          sha: "abc123",
          status: "failed",
        },
      }),
    });

    expect(repo.setPipelineStatus).toHaveBeenCalledWith(
      "conn-1",
      "team/service",
      { ref: "feature/VWP-1", sha: "abc123", mergeRequestIds: ["42"] },
      "failed",
    );
    expect(outcome).toMatchObject({ ok: true, linked: 3 });
  });
});

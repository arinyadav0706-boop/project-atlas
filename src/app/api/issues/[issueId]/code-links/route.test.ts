import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/features/authentication/services/actor.service", async () => {
  const { UnauthorizedError } = await import("@/shared/lib/errors");
  const getActor = vi.fn();
  const requireActor = async () => {
    const a = await getActor();
    if (!a) throw new UnauthorizedError();
    return a;
  };
  return { getActor, requireActor, requireMutationActor: requireActor };
});
vi.mock("@/features/code-integration/services/code-integration.service", () => ({
  CodeIntegrationService: { linksForIssue: vi.fn(), pageForIssue: vi.fn() },
}));
// Present only so the test can prove the route never reaches for it: `get`
// records a "recently viewed" item, which reading code links must not (BR-18).
vi.mock("@/features/issues/services/issue.service", () => ({
  IssueService: { get: vi.fn() },
}));

import { getActor } from "@/features/authentication/services/actor.service";
import { CodeIntegrationService } from "@/features/code-integration/services/code-integration.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { NotFoundError } from "@/shared/lib/errors";
import { GET } from "./route";

const actorMock = vi.mocked(getActor);
const svc = vi.mocked(CodeIntegrationService);
const params = { params: Promise.resolve({ issueId: "issue-1" }) };
const actor = { userId: "u1", orgRole: "MEMBER" as const, organizationId: "org-1" };
const req = (query = "") =>
  new NextRequest(`http://localhost/api/issues/issue-1/code-links${query}`);

beforeEach(() => {
  vi.resetAllMocks();
  actorMock.mockResolvedValue(actor);
});

describe("GET /issues/:id/code-links", () => {
  it("401 when unauthenticated", async () => {
    actorMock.mockResolvedValue(null);
    expect((await GET(req(), params)).status).toBe(401);
  });

  it("keeps the bare array with no paging parameters", async () => {
    svc.linksForIssue.mockResolvedValue([{ id: "l1" }] as never);
    const res = await GET(req(), params);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: "l1" }]);
    expect(svc.linksForIssue).toHaveBeenCalledWith(actor, "issue-1");
    expect(svc.pageForIssue).not.toHaveBeenCalled();
    expect(IssueService.get).not.toHaveBeenCalled();
  });

  it("ignores an unrelated parameter, so a cache-buster doesn't change the shape", async () => {
    svc.linksForIssue.mockResolvedValue([] as never);
    await GET(req("?_=123"), params);
    expect(svc.pageForIssue).not.toHaveBeenCalled();
  });

  it.each(["?kind=COMMIT", "?q=abc", "?repository=team%2Fweb", "?cursor=x", "?limit=5"])(
    "returns a page with %s",
    async (query) => {
      const body = { items: [], nextCursor: null, repositories: [] };
      svc.pageForIssue.mockResolvedValue(body);
      const res = await GET(req(query), params);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(body);
      expect(svc.linksForIssue).not.toHaveBeenCalled();
    },
  );

  it("validates the query and applies the default page size", async () => {
    svc.pageForIssue.mockResolvedValue({ items: [], nextCursor: null, repositories: [] });
    await GET(req("?kind=MERGE_REQUEST&q=%20login%20"), params);
    expect(svc.pageForIssue).toHaveBeenCalledWith(actor, "issue-1", {
      kind: "MERGE_REQUEST",
      q: "login",
      repository: undefined,
      cursor: undefined,
      limit: 10,
    });
  });

  it.each(["?limit=51", "?limit=0", "?kind=TAG", `?q=${"x".repeat(201)}`])(
    "422 for %s",
    async (query) => {
      expect((await GET(req(query), params)).status).toBe(422);
      expect(svc.pageForIssue).not.toHaveBeenCalled();
    },
  );

  it("maps an invisible issue to 404", async () => {
    svc.linksForIssue.mockRejectedValue(new NotFoundError("Issue not found."));
    expect((await GET(req(), params)).status).toBe(404);
  });
});

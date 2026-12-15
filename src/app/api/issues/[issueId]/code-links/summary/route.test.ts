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
  CodeIntegrationService: { summaryForIssue: vi.fn() },
}));

import { getActor } from "@/features/authentication/services/actor.service";
import { CodeIntegrationService } from "@/features/code-integration/services/code-integration.service";
import { NotFoundError } from "@/shared/lib/errors";
import { GET } from "./route";

const actorMock = vi.mocked(getActor);
const svc = vi.mocked(CodeIntegrationService);
const params = { params: Promise.resolve({ issueId: "issue-1" }) };
const actor = { userId: "u1", orgRole: "MEMBER" as const, organizationId: "org-1" };
const req = () =>
  new NextRequest("http://localhost/api/issues/issue-1/code-links/summary");

beforeEach(() => vi.resetAllMocks());

describe("GET /issues/:id/code-links/summary", () => {
  it("401 when unauthenticated", async () => {
    actorMock.mockResolvedValue(null);
    expect((await GET(req(), params)).status).toBe(401);
  });

  it("200 with the summary", async () => {
    actorMock.mockResolvedValue(actor);
    const body = {
      counts: { MERGE_REQUEST: 0, BRANCH: 0, COMMIT: 0 },
      mergeRequests: [],
      branches: [],
      commits: [],
    };
    svc.summaryForIssue.mockResolvedValue(body);
    const res = await GET(req(), params);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(body);
    expect(svc.summaryForIssue).toHaveBeenCalledWith(actor, "issue-1");
  });

  it("maps an invisible issue to 404", async () => {
    actorMock.mockResolvedValue(actor);
    svc.summaryForIssue.mockRejectedValue(new NotFoundError("Issue not found."));
    expect((await GET(req(), params)).status).toBe(404);
  });
});

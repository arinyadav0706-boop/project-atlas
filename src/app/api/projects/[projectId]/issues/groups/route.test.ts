import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The project Issues page's next batch of assignee or priority groups (FILT-14).
vi.mock("@/features/authentication/services/actor.service", async () => {
  const { UnauthorizedError } = await import("@/shared/lib/errors");
  const getActor = vi.fn();
  const requireActor = async () => {
    const a = await getActor();
    if (!a) throw new UnauthorizedError();
    return a;
  };
  return { getActor, requireActor };
});
vi.mock("@/features/issues/services/issue.service", () => ({
  IssueService: { listGroupedBy: vi.fn() },
}));

import { getActor } from "@/features/authentication/services/actor.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { GET } from "./route";

const actorMock = vi.mocked(getActor);
const svc = vi.mocked(IssueService);
const params = { params: Promise.resolve({ projectId: "proj-1" }) };
const actor = { userId: "u1", orgRole: "MEMBER" as const, organizationId: "org-1" };
const URL_BASE = "http://localhost/api/projects/proj-1/issues/groups";

beforeEach(() => vi.resetAllMocks());

describe("GET /projects/:id/issues/groups", () => {
  it("401 when unauthenticated", async () => {
    actorMock.mockResolvedValue(null);
    const res = await GET(new NextRequest(`${URL_BASE}?group=assignee`), params);
    expect(res.status).toBe(401);
    expect(svc.listGroupedBy).not.toHaveBeenCalled();
  });

  it("reads the page's own query and passes the group offset through", async () => {
    actorMock.mockResolvedValue(actor);
    svc.listGroupedBy.mockResolvedValue({ by: "assignee", statuses: [], groups: [], counts: {}, more: 0, total: 0 } as never);
    const res = await GET(
      new NextRequest(`${URL_BASE}?group=assignee&due=TODAY&openOnly=true&statusId=st-2&sort=DUE_DATE_ASC&take=25&groupOffset=30`),
      params,
    );
    expect(res.status).toBe(200);
    expect(svc.listGroupedBy).toHaveBeenCalledWith(actor, "proj-1", {
      by: "assignee",
      filter: expect.objectContaining({ due: "TODAY", openOnly: true }),
      statusId: "st-2",
      sort: "DUE_DATE_ASC",
      take: 25,
      groupOffset: 30,
    });
  });

  it("422 for a list that isn't grouped by person or priority, or a negative offset", async () => {
    actorMock.mockResolvedValue(actor);
    expect((await GET(new NextRequest(`${URL_BASE}?group=status`), params)).status).toBe(422);
    expect((await GET(new NextRequest(`${URL_BASE}?group=priority&groupOffset=-1`), params)).status).toBe(422);
    expect(svc.listGroupedBy).not.toHaveBeenCalled();
  });
});

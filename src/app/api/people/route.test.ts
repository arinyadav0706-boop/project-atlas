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
vi.mock("@/features/people/services/people.service", () => ({
  PeopleService: { search: vi.fn() },
}));

import { getActor } from "@/features/authentication/services/actor.service";
import { PeopleService } from "@/features/people/services/people.service";
import { GET } from "./route";
import { NotFoundError } from "@/shared/lib/errors";

const actorMock = vi.mocked(getActor);
const svc = vi.mocked(PeopleService);
const actor = { userId: "u1", orgRole: "MEMBER" as const, organizationId: "org-1" };
const req = (qs = "") => new NextRequest(`http://localhost/api/people${qs}`);

beforeEach(() => vi.resetAllMocks());

describe("GET /people", () => {
  it("401 when unauthenticated (a deactivated session resolves to no actor)", async () => {
    actorMock.mockResolvedValue(null);
    expect((await GET(req())).status).toBe(401);
    expect(svc.search).not.toHaveBeenCalled();
  });

  it("200 for any member, with the parsed query", async () => {
    actorMock.mockResolvedValue(actor);
    svc.search.mockResolvedValue({ items: [], nextCursor: null });
    const res = await GET(req("?q=%20pri%20&limit=5&projectId=p1"));
    expect(res.status).toBe(200);
    expect(svc.search).toHaveBeenCalledWith(actor, { q: "pri", limit: 5, projectId: "p1" });
  });

  it("422 for a page size past 50", async () => {
    actorMock.mockResolvedValue(actor);
    expect((await GET(req("?limit=500"))).status).toBe(422);
  });

  it("404 when the project isn't the caller's", async () => {
    actorMock.mockResolvedValue(actor);
    svc.search.mockRejectedValue(new NotFoundError("Project not found."));
    expect((await GET(req("?projectId=elsewhere"))).status).toBe(404);
  });
});

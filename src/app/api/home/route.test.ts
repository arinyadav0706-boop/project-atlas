import { beforeEach, expect, it, vi } from "vitest";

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
vi.mock("@/features/home/services/home.service", () => ({
  HomeService: { getHome: vi.fn() },
}));

import { getActor } from "@/features/authentication/services/actor.service";
import { HomeService } from "@/features/home/services/home.service";
import { NextRequest } from "next/server";
import { GET } from "./route";

const req = (q = "") => new NextRequest(`http://localhost/api/home${q}`);

const actorMock = vi.mocked(getActor);
const svc = vi.mocked(HomeService);
const actor = { userId: "u1", orgRole: "MEMBER" as const, organizationId: "org-1" };

beforeEach(() => vi.resetAllMocks());

it("401 when unauthenticated", async () => {
  actorMock.mockResolvedValue(null);
  expect((await GET(req())).status).toBe(401);
  expect(svc.getHome).not.toHaveBeenCalled();
});

it("200 with the composed home payload", async () => {
  actorMock.mockResolvedValue(actor);
  svc.getHome.mockResolvedValue({
    period: "sprint",
    summary: {
      open: 0,
      projects: 0,
      due: 0,
      overdue: 0,
      inProgress: 0,
      inReview: 0,
      blocked: 0,
      completed: 0,
      completedBefore: 0,
      completedFrom: "2026-12-14",
      completedTo: "2026-12-16",
      completedByDay: [],
    },
    sprint: null,
    myWeek: null,
    myWork: { items: [], truncated: false, total: 0, dueThisWeek: 0 },
    attention: { items: [], truncated: false },
    statusMix: { todo: 0, inProgress: 0, inReview: 0, blocked: 0 },
    approvals: null,
    activity: { items: [], truncated: false },
    upcoming: [],
    starredProjects: [],
    recentProjects: [],
  });
  const res = await GET(req("?period=sprint"));
  expect(res.status).toBe(200);
  expect(svc.getHome).toHaveBeenCalledWith(actor, "sprint");
});

it("falls back to this week for an unknown period", async () => {
  actorMock.mockResolvedValue(actor);
  svc.getHome.mockResolvedValue({} as never);
  await GET(req("?period=decade"));
  expect(svc.getHome).toHaveBeenCalledWith(actor, "week");
});

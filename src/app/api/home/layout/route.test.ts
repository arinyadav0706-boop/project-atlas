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
vi.mock("@/features/home/services/home-layout.service", () => ({
  HomeLayoutService: { get: vi.fn(), save: vi.fn(), reset: vi.fn() },
}));

import { NextRequest } from "next/server";
import { getActor } from "@/features/authentication/services/actor.service";
import { HomeLayoutService } from "@/features/home/services/home-layout.service";
import { HOME_ROWS } from "@/features/home/lib/home-layout";
import { DELETE, GET, PUT } from "./route";

const actorMock = vi.mocked(getActor);
const svc = vi.mocked(HomeLayoutService);
const actor = { userId: "u1", orgRole: "MEMBER" as const, organizationId: "org-1" };
const put = (body: unknown) =>
  PUT(new NextRequest("http://localhost/api/home/layout", { method: "PUT", body: JSON.stringify(body) }));

beforeEach(() => vi.resetAllMocks());

it("401 when unauthenticated", async () => {
  actorMock.mockResolvedValue(null);
  expect((await GET()).status).toBe(401);
  expect((await put({ rows: [...HOME_ROWS], hidden: [] })).status).toBe(401);
  expect((await DELETE()).status).toBe(401);
});

it("422 for rows that are not the six once each", async () => {
  actorMock.mockResolvedValue(actor);
  expect((await put({ rows: HOME_ROWS.slice(1), hidden: [] })).status).toBe(422);
  expect((await put({ rows: [...HOME_ROWS], hidden: ["focus"] })).status).toBe(422);
  expect(svc.save).not.toHaveBeenCalled();
});

it("saves a valid layout and resets with 204", async () => {
  actorMock.mockResolvedValue(actor);
  svc.save.mockResolvedValue({ rows: [...HOME_ROWS], hidden: ["myWeek"], customized: true });
  const res = await put({ rows: [...HOME_ROWS], hidden: ["myWeek"] });
  expect(res.status).toBe(200);
  expect(svc.save).toHaveBeenCalledWith(actor, { rows: [...HOME_ROWS], hidden: ["myWeek"] });
  expect((await DELETE()).status).toBe(204);
  expect(svc.reset).toHaveBeenCalledWith(actor);
});

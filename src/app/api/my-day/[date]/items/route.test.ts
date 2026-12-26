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
vi.mock("@/features/my-day/services/my-day.service", () => ({
  MyDayService: { add: vi.fn() },
}));

import { NextRequest } from "next/server";
import { getActor } from "@/features/authentication/services/actor.service";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { ConflictError } from "@/shared/lib/errors";
import type { MyDayDto } from "@/features/my-day/types/my-day.types";
import { POST } from "./route";

const actorMock = vi.mocked(getActor);
const svc = vi.mocked(MyDayService);
const actor = { userId: "u1", orgRole: "MEMBER" as const, organizationId: "org-1" };
const day = { date: "2026-12-27", items: [] } as unknown as MyDayDto;
const post = (date: string, body: unknown) =>
  POST(new NextRequest(`http://localhost/api/my-day/${date}/items`, { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ date }),
  });

beforeEach(() => vi.resetAllMocks());

it("401 when unauthenticated", async () => {
  actorMock.mockResolvedValue(null);
  expect((await post("today", { issueId: "i1" })).status).toBe(401);
});

it("422 for a bad date or body", async () => {
  actorMock.mockResolvedValue(actor);
  expect((await post("someday", { issueId: "i1" })).status).toBe(422);
  expect((await post("today", { issueId: "i1", userId: "u2" })).status).toBe(422);
  expect(svc.add).not.toHaveBeenCalled();
});

it("201 when added, 200 when it was already there", async () => {
  actorMock.mockResolvedValue(actor);
  svc.add.mockResolvedValueOnce({ created: true, day });
  expect((await post("today", { issueId: "i1" })).status).toBe(201);
  expect(svc.add).toHaveBeenCalledWith(actor, "today", "i1");
  svc.add.mockResolvedValueOnce({ created: false, day });
  expect((await post("2026-12-27", { issueId: "i1" })).status).toBe(200);
});

it("409 carries today for a page left open overnight", async () => {
  actorMock.mockResolvedValue(actor);
  svc.add.mockRejectedValue(new ConflictError("It's a new day.", { today: "2026-12-28" }));
  const res = await post("2026-12-27", { issueId: "i1" });
  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({ today: "2026-12-28" });
});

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
vi.mock("@/features/projects/services/project.service", () => ({
  ProjectService: { create: vi.fn() },
}));
vi.mock("@/features/projects/services/project-directory.service", () => ({
  ProjectDirectoryService: { list: vi.fn() },
}));

import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { ProjectDirectoryService } from "@/features/projects/services/project-directory.service";
import { GET, POST } from "./route";
import { ConflictError } from "@/shared/lib/errors";

const actorMock = vi.mocked(getActor);
const svc = vi.mocked(ProjectService);
const directory = vi.mocked(ProjectDirectoryService);
const actor = { userId: "u1", orgRole: "MEMBER" as const, organizationId: "org-1" };
const URL_BASE = "http://localhost/api/projects";

function jsonReq(body: unknown) {
  return new NextRequest(URL_BASE, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => vi.resetAllMocks());

describe("GET /projects", () => {
  it("401 when unauthenticated", async () => {
    actorMock.mockResolvedValue(null);
    expect((await GET(new NextRequest(URL_BASE))).status).toBe(401);
  });
  it("asks for the first 25 active projects when nothing is specified", async () => {
    actorMock.mockResolvedValue(actor);
    directory.list.mockResolvedValue({ items: [] } as never);
    expect((await GET(new NextRequest(URL_BASE))).status).toBe(200);
    expect(directory.list).toHaveBeenCalledWith(actor, {
      status: "ACTIVE",
      q: "",
      starred: false,
      take: 25,
    });
  });
  it("passes the filters on", async () => {
    actorMock.mockResolvedValue(actor);
    directory.list.mockResolvedValue({ items: [] } as never);
    await GET(new NextRequest(`${URL_BASE}?status=ARCHIVED&q=%20api%20&starred=true&take=4&cursor=x`));
    expect(directory.list).toHaveBeenCalledWith(actor, {
      status: "ARCHIVED",
      q: "api",
      starred: true,
      take: 4,
      cursor: "x",
    });
  });
  it.each(["status=GONE", "take=0", "take=101", "take=many", "starred=yes"])(
    "422 on ?%s",
    async (query) => {
      actorMock.mockResolvedValue(actor);
      expect((await GET(new NextRequest(`${URL_BASE}?${query}`))).status).toBe(422);
      expect(directory.list).not.toHaveBeenCalled();
    },
  );
});

describe("POST /projects", () => {
  it("401 when unauthenticated", async () => {
    actorMock.mockResolvedValue(null);
    expect((await POST(jsonReq({ key: "ENG", name: "Engineering" }))).status).toBe(401);
  });
  it("422 on invalid body (missing name)", async () => {
    actorMock.mockResolvedValue(actor);
    const res = await POST(jsonReq({ key: "ENG" }));
    expect(res.status).toBe(422);
    expect(svc.create).not.toHaveBeenCalled();
  });
  it("201 on success", async () => {
    actorMock.mockResolvedValue(actor);
    svc.create.mockResolvedValue({ id: "p1", key: "ENG" } as never);
    expect((await POST(jsonReq({ key: "ENG", name: "Engineering" }))).status).toBe(201);
  });
  it("maps ConflictError (duplicate key) → 409", async () => {
    actorMock.mockResolvedValue(actor);
    svc.create.mockRejectedValue(
      new ConflictError("A project with key ENG already exists."),
    );
    expect((await POST(jsonReq({ key: "ENG", name: "Engineering" }))).status).toBe(409);
  });
});

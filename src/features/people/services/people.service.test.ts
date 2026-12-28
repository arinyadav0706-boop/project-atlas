import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/people/repositories/people.repository", () => ({
  PeopleRepository: { search: vi.fn(), cursorRow: vi.fn() },
}));
vi.mock("@/features/projects/services/project.service", () => ({
  ProjectService: { getContext: vi.fn() },
}));

import { PeopleRepository } from "@/features/people/repositories/people.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import { PeopleService, toPersonDto } from "./people.service";
import { peopleQuerySchema } from "@/features/people/validation/people.schemas";
import { NotFoundError, ValidationError } from "@/shared/lib/errors";

const repo = vi.mocked(PeopleRepository);
const projects = vi.mocked(ProjectService);
const member: Actor = { userId: "me", orgRole: "MEMBER", organizationId: "org-1" };

const row = (id: string, extra: object = {}) => ({
  id,
  name: `Name ${id}`,
  email: `${id}@x.com`,
  avatarUrl: null,
  teamMemberships: [],
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  repo.cursorRow.mockResolvedValue({ id: "b", name: "Name b" });
});

describe("toPersonDto", () => {
  it("returns only directory fields, with the team and project role flattened", () => {
    const dto = toPersonDto({
      ...row("u1"),
      avatarUrl: "https://x/a.png",
      teamMemberships: [{ team: { id: "t1", name: "Platform" } }],
      projectMemberships: [{ role: "LEAD" }],
      // Whatever else a row might carry never reaches the DTO.
      ...({ orgRole: "ADMIN", passwordHash: "secret" } as object),
    } as Parameters<typeof toPersonDto>[0]);
    expect(dto).toEqual({
      id: "u1",
      name: "Name u1",
      email: "u1@x.com",
      avatarUrl: "https://x/a.png",
      team: { id: "t1", name: "Platform" },
      projectRole: "LEAD",
    });
  });

  it("has no team and no role when there are none", () => {
    expect(toPersonDto(row("u2"))).toMatchObject({ team: null, projectRole: null });
  });
});

describe("PeopleService.search", () => {
  it("reads the caller's organization, one row past the page to know if there is more", async () => {
    repo.search.mockResolvedValue([row("a"), row("b"), row("c")] as never);
    const page = await PeopleService.search(member, peopleQuerySchema.parse({ limit: "2", q: " pri " }));
    expect(repo.search).toHaveBeenCalledWith({
      organizationId: "org-1",
      q: "pri",
      after: undefined,
      take: 3,
      projectId: undefined,
    });
    expect(page.items.map((p) => p.id)).toEqual(["a", "b"]);
    expect(page.nextCursor).toBe("b");
  });

  it("has no next page when the extra row isn't there", async () => {
    repo.search.mockResolvedValue([row("a")] as never);
    const page = await PeopleService.search(member, peopleQuerySchema.parse({}));
    expect(page.nextCursor).toBeNull();
    expect(repo.search).toHaveBeenCalledWith(expect.objectContaining({ q: undefined, take: 21 }));
  });

  it("annotates a project in the caller's organization", async () => {
    projects.getContext.mockResolvedValue({ id: "p1", organizationId: "org-1" } as never);
    repo.search.mockResolvedValue([] as never);
    await PeopleService.search(member, peopleQuerySchema.parse({ projectId: "p1" }));
    expect(repo.search).toHaveBeenCalledWith(expect.objectContaining({ projectId: "p1" }));
  });

  it("answers 404 for another organization's project or a missing one", async () => {
    projects.getContext.mockResolvedValue({ id: "p1", organizationId: "org-2" } as never);
    await expect(PeopleService.search(member, peopleQuerySchema.parse({ projectId: "p1" }))).rejects.toBeInstanceOf(NotFoundError);
    projects.getContext.mockResolvedValue(null);
    await expect(PeopleService.search(member, peopleQuerySchema.parse({ projectId: "p1" }))).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.search).not.toHaveBeenCalled();
  });

  it("refuses a cursor that isn't one of the organization's people", async () => {
    repo.cursorRow.mockResolvedValue(null);
    await expect(PeopleService.search(member, peopleQuerySchema.parse({ cursor: "foreign" }))).rejects.toBeInstanceOf(ValidationError);
    expect(repo.cursorRow).toHaveBeenCalledWith("foreign", "org-1");
    expect(repo.search).not.toHaveBeenCalled();
  });

  it("starts the next page after the cursor person's name and id", async () => {
    repo.search.mockResolvedValue([] as never);
    await PeopleService.search(member, peopleQuerySchema.parse({ cursor: "b" }));
    expect(repo.search).toHaveBeenCalledWith(expect.objectContaining({ after: { id: "b", name: "Name b" } }));
  });
});

describe("peopleQuerySchema", () => {
  it("defaults to 20 and caps the page at 50", () => {
    expect(peopleQuerySchema.parse({}).limit).toBe(20);
    expect(() => peopleQuerySchema.parse({ limit: "51" })).toThrow();
    expect(() => peopleQuerySchema.parse({ limit: "0" })).toThrow();
  });

  it("caps the query at 100 characters after trimming", () => {
    expect(peopleQuerySchema.parse({ q: `  ${"a".repeat(100)}  ` }).q).toHaveLength(100);
    expect(() => peopleQuerySchema.parse({ q: "a".repeat(101) })).toThrow();
  });

  it("refuses a NUL byte, which Postgres can't store in text", () => {
    expect(peopleQuerySchema.safeParse({ q: "a\u0000" }).success).toBe(false);
    expect(peopleQuerySchema.safeParse({ q: "a" }).success).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  directoryUrl,
  readDirectoryUrl,
} from "@/features/projects/lib/project-directory-query";

const read = (url: string) => readDirectoryUrl(new URL(url, "http://x").searchParams);

describe("the Projects address", () => {
  it("is bare for the plain page", () => {
    expect(read("/projects")).toEqual({
      query: { status: "ACTIVE", q: "", starredOnly: false },
      layout: "list",
    });
    expect(directoryUrl(read("/projects").query, "list")).toBe("/projects");
  });

  it("survives a round trip", () => {
    const query = { status: "ARCHIVED" as const, q: "R&D = 100%", starredOnly: true };
    expect(read(directoryUrl(query, "grid"))).toEqual({ query, layout: "grid" });
  });

  it("falls back to the plain page for values it doesn't know", () => {
    expect(read("/projects?status=gone&starred=yes&view=map")).toEqual(read("/projects"));
  });
});

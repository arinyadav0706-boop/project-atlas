import { describe, expect, it } from "vitest";
import { projectsLabel } from "./workspace-parts";

describe("projectsLabel (count line, PERF-28)", () => {
  it("names the projects with a match", () => {
    expect(projectsLabel(1, 40)).toBe("1 project");
    expect(projectsLabel(5, 40)).toBe("5 projects");
  });

  it("bounds the count by the scope when it wasn't read (past 10,000 matches)", () => {
    expect(projectsLabel(null, 40)).toBe("up to 40 projects");
    expect(projectsLabel(null, 1200)).toBe("up to 1,200 projects");
  });
});

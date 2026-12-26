import { describe, expect, it } from "vitest";
import { personUnestimatedHref, unassignedHref, unestimatedHref } from "./workload-links";
import { workloadQuery, withWorkloadQuery } from "./workload-query";

describe("the Workload page's links open what they count", () => {
  it("carries a team as its people scope (ADR-0073 §1, BR-18)", () => {
    expect(unestimatedHref({ teamId: "t1", projectId: null, sprintId: null })).toBe(
      "/issues?teamId=t1&hasEstimate=false&openOnly=true",
    );
    expect(unestimatedHref({ teamId: "t1", projectId: null, sprintId: "s1" })).toBe(
      "/issues?teamId=t1&hasEstimate=false&openOnly=true&sprintId=s1",
    );
  });

  it("carries a lead's project as projectIds (BR-17)", () => {
    expect(unestimatedHref({ teamId: null, projectId: "p1", sprintId: null })).toBe(
      "/issues?projectIds=p1&hasEstimate=false&openOnly=true",
    );
  });

  it("opens unassigned work in exactly the projects it was counted in (BR-19)", () => {
    expect(unassignedHref({ projectIds: ["p1", "p2"], sprintId: null })).toBe(
      "/issues?projectIds=p1&projectIds=p2&unassigned=true&openOnly=true",
    );
  });

  it("opens one person's unestimated work by assignee", () => {
    expect(personUnestimatedHref("u1")).toBe("/issues?assigneeId=u1&hasEstimate=false&openOnly=true");
    expect(personUnestimatedHref("u1", "p1")).toContain("projectIds=p1");
  });
});

describe("workloadQuery carries the scope and the filter to every Workload link", () => {
  it("prefers a team, and adds the sprint filter", () => {
    expect(workloadQuery({ teamId: "t1", projectId: "p1", sprint: "active" })).toBe("teamId=t1&sprint=active");
    expect(workloadQuery({ projectId: "p1" })).toBe("projectId=p1");
  });

  it("adds extra keys, and no '?' when there is nothing to carry", () => {
    expect(withWorkloadQuery("/workload/people", "teamId=t1", { person: "u1" })).toBe(
      "/workload/people?teamId=t1&person=u1",
    );
    expect(withWorkloadQuery("/workload", "")).toBe("/workload");
  });
});

import { describe, expect, it } from "vitest";
import { isActivePath, navItems } from "./nav-items";

const labels = (isOrgAdmin: boolean, managesTeam: boolean) =>
  navItems({ isOrgAdmin, managesTeam }).map((item) => item.label);

const EVERYONE = ["Home", "Projects", "Issues", "Inbox", "Dashboards", "Delivery", "Timesheets"];

describe("navItems", () => {
  it.each([
    ["a member", false, false, EVERYONE],
    ["a team manager", false, true, [...EVERYONE, "My team", "Workload"]],
    ["an org admin", true, false, [...EVERYONE, "Workload"]],
    ["an org admin who manages a team", true, true, [...EVERYONE, "My team", "Workload"]],
  ])("%s", (_who, isOrgAdmin, managesTeam, expected) => {
    expect(labels(isOrgAdmin, managesTeam)).toEqual(expected);
  });

  it("offers Workload to a project lead who manages no team (21_workload BR-17)", () => {
    const items = navItems({ isOrgAdmin: false, managesTeam: false, hasWorkloadScope: true });
    expect(items.map((item) => item.label)).toEqual([...EVERYONE, "Workload"]);
  });

  it("offers no Approvals link while it has no page (TS-9)", () => {
    expect(labels(true, true)).not.toContain("Approvals");
  });
});

describe("isActivePath", () => {
  it("stays on for pages under the link", () => {
    expect(isActivePath("/projects/p1/board", "/projects")).toBe(true);
  });

  it("is not fooled by a path that only starts the same", () => {
    expect(isActivePath("/issues-archive", "/issues")).toBe(false);
  });
});

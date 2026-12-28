import { describe, expect, it } from "vitest";
import { filterChips } from "./workspace-filter-row";
import type { FilterNamesDto } from "@/features/saved-views/types/saved-view.types";

const names: FilterNamesDto = {
  sprints: { s1: "VMOB Sprint 4" },
  teams: { t1: "Platform" },
  issues: { e1: "VDP-12 Checkout revamp", p1: "VDP-40 Login page" },
  labels: { l1: "backend", l2: "api", l3: "ux", l4: "perf" },
  components: { c1: "Payments" },
  people: { u9: "Ravi Menon" },
};
const labels = (filter: Parameters<typeof filterChips>[0], n?: FilterNamesDto) =>
  filterChips(filter, [], "me", n).map((c) => c.label);

describe("filterChips names what a link carries (audit I-19)", () => {
  it("names the sprint, team, epic, parent and component", () => {
    expect(
      labels(
        { sprintId: "s1", teamId: "t1", epicId: "e1", parentId: "p1", componentIds: ["c1"] },
        names,
      ),
    ).toEqual([
      "Sprint: VMOB Sprint 4",
      "Team: Platform",
      "Epic: VDP-12 Checkout revamp",
      "Subtasks of VDP-40 Login page",
      "Component: Payments",
    ]);
  });

  it("lists up to three labels, then counts the rest", () => {
    expect(labels({ labelIds: ["l1", "l2"] }, names)).toEqual(["Labels: backend, api"]);
    expect(labels({ labelIds: ["l1", "l2", "l3", "l4"] }, names)).toEqual([
      "Labels: backend, api +2",
    ]);
  });

  it("keeps the neutral words for an id the viewer can't see", () => {
    expect(labels({ sprintId: "hidden", labelIds: ["l1", "hidden"] }, names)).toEqual([
      "One sprint",
      "Labels (2)",
    ]);
    expect(labels({ teamId: "t1" })).toEqual(["One team"]);
  });
});

describe("people outside the picker's list (FILT-20)", () => {
  it("names them from the directory, and keeps the neutral words without a name", () => {
    expect(labels({ scope: "all", assigneeId: "u9" }, names)).toEqual(["All active projects", "Assignee: Ravi Menon"]);
    expect(labels({ reporterId: "u9" }, names)).toEqual(["Reporter: Ravi Menon"]);
    expect(labels({ assigneeId: "gone" }, names)).toEqual(["Assignee: One person"]);
    expect(labels({ assigneeId: "me" }, names)).toEqual(["Assignee: Me"]);
  });
});

describe("the No team chip (RP-22)", () => {
  it("says No team, clears only itself, and gives way to a named team", () => {
    const chips = filterChips({ noTeam: true, openOnly: true }, [], "me");
    expect(chips.map((c) => c.label)).toEqual(["Open only", "Team: No team"]);
    expect(chips[1]!.clear({ noTeam: true, openOnly: true })).toEqual({ openOnly: true });
    expect(labels({ noTeam: true, teamId: "t1" }, names)).toEqual(["Team: Platform"]);
  });
});

describe("the report scope chip (ADR-0098)", () => {
  it("says the list reads every active project, first, and clears back to the viewer's own", () => {
    const chips = filterChips({ scope: "all", openOnly: true }, [], "me");
    expect(chips.map((c) => c.label)).toEqual(["All active projects", "Open only"]);
    expect(chips[0]!.clear({ scope: "all", openOnly: true })).toEqual({ openOnly: true });
  });
});

import { describe, expect, it } from "vitest";
import { deleteConsequence, selfAndDescendants, teamInitials, treeRows } from "./team-tree";

const T = (id: string, name: string, parentTeamId: string | null = null, memberCount = 0) => ({
  id,
  name,
  parentTeamId,
  memberCount,
});

const teams = [
  T("ops", "Operations", null, 31),
  T("eng", "Engineering", null, 6),
  T("plat", "Platform", "eng", 24),
  T("bill", "Billing API", "eng", 15),
  T("mob", "Mobile App", "eng", 18),
  T("edge", "Edge", "plat", 3),
  T("cs", "Customer Success", null, 40),
];

describe("treeRows", () => {
  it("walks depth-first with siblings by name", () => {
    const rows = treeRows(teams, new Set());
    expect(rows.map((r) => `${"-".repeat(r.depth)}${r.team.name}`)).toEqual([
      "Customer Success",
      "Engineering",
      "-Billing API",
      "-Mobile App",
      "-Platform",
      "--Edge",
      "Operations",
    ]);
    expect(rows.find((r) => r.team.id === "eng")?.hasChildren).toBe(true);
    expect(rows.find((r) => r.team.id === "bill")?.hasChildren).toBe(false);
  });

  it("hides everything under a collapsed team", () => {
    const rows = treeRows(teams, new Set(["eng"]));
    expect(rows.map((r) => r.team.id)).toEqual(["cs", "eng", "ops"]);
  });

  it("shows a team whose parent is missing as a root, and survives a cycle", () => {
    const rows = treeRows([T("a", "A", "gone"), T("b", "B", "c"), T("c", "C", "b")], new Set());
    expect(rows.map((r) => r.team.id)).toEqual(["a"]);
  });
});

describe("selfAndDescendants", () => {
  it("is the team and everything under it", () => {
    expect([...selfAndDescendants("eng", teams)].sort()).toEqual(["bill", "edge", "eng", "mob", "plat"]);
    expect([...selfAndDescendants("plat", teams)].sort()).toEqual(["edge", "plat"]);
  });
});

describe("deleteConsequence", () => {
  const D = (memberCount: number, childTeamNames: string[] = [], parentTeamName: string | null = null, childTeamCount = childTeamNames.length) => ({
    memberCount,
    childTeamNames,
    childTeamCount,
    parentTeamName,
  });

  it("moves sub-teams to the top level and names the members (Stitch 24g)", () => {
    expect(deleteConsequence(D(6, ["Billing API", "Mobile App", "Platform"]))).toBe(
      "Billing API, Mobile App and Platform move to the top level. Its 6 members leave the team but stay in the organization.",
    );
  });

  it("moves sub-teams under the parent when there is one", () => {
    expect(deleteConsequence(D(24, ["Edge"], "Engineering"))).toBe(
      "Edge moves under Engineering. Its 24 members leave the team but stay in the organization.",
    );
  });

  it("counts the sub-teams past the names it was given (BR-12)", () => {
    expect(deleteConsequence(D(0, ["A", "B"], "Root", 3))).toBe(
      "A, B and 1 more team move under Root. It has no members.",
    );
    expect(deleteConsequence(D(0, ["A"], null, 13))).toBe(
      "A and 12 more teams move to the top level. It has no members.",
    );
  });

  it("says so when there are no members, and uses the singular", () => {
    expect(deleteConsequence(D(0))).toBe("It has no members.");
    expect(deleteConsequence(D(1))).toBe("Its 1 member leaves the team but stays in the organization.");
  });
});

describe("teamInitials", () => {
  it("takes two words' first letters, or a single word's first two", () => {
    expect(teamInitials("Product & Design")).toBe("PD");
    expect(teamInitials("Platform")).toBe("PL");
    expect(teamInitials("Billing API")).toBe("BA");
    expect(teamInitials("  ")).toBe("?");
  });
});

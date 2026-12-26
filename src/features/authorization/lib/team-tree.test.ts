import { describe, expect, it } from "vitest";
import { descendantTeamIds, managedTeamIds } from "./team-tree";

const rows = [
  { id: "eng", parentTeamId: null, managerId: "dir" },
  { id: "pay", parentTeamId: "eng", managerId: "mgr" },
  { id: "pay-api", parentTeamId: "pay", managerId: null },
  { id: "design", parentTeamId: null, managerId: "other" },
];

describe("the nested-team walk (ADR-0032)", () => {
  it("reaches every team below a root, at any depth", () => {
    expect([...descendantTeamIds(["eng"], rows)].sort()).toEqual(["eng", "pay", "pay-api"]);
  });

  it("gives a manager their teams and everything under them, nothing beside", () => {
    expect([...managedTeamIds("mgr", rows)].sort()).toEqual(["pay", "pay-api"]);
    expect([...managedTeamIds("dir", rows)].sort()).toEqual(["eng", "pay", "pay-api"]);
    expect(managedTeamIds("nobody", rows).size).toBe(0);
  });

  it("stops on a cycle instead of spinning", () => {
    const loop = [
      { id: "a", parentTeamId: "b", managerId: "m" },
      { id: "b", parentTeamId: "a", managerId: null },
    ];
    expect([...managedTeamIds("m", loop)].sort()).toEqual(["a", "b"]);
  });
});

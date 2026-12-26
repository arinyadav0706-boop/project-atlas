import { describe, expect, it } from "vitest";
import { hasRoom } from "./focus-lists";
import type { WorkloadRowDto, WorkloadStatus } from "@/features/workload/types/workload.types";

const row = (name: string, status: WorkloadStatus, remainingMinutes = 0): WorkloadRowDto => ({
  userId: name,
  name,
  email: `${name}@x.com`,
  avatarUrl: null,
  openIssues: status === "IDLE" ? 0 : 1,
  unestimated: 0,
  points: 0,
  estimatedMinutes: remainingMinutes,
  loggedMinutes: 0,
  remainingMinutes,
  weeksOfWork: 0,
  status,
});

describe("hasRoom (21_workload BR-21)", () => {
  it("names idle people — an all-idle team is not 'nobody has room'", () => {
    expect(hasRoom([row("Bo", "IDLE"), row("Ana", "IDLE")]).map((r) => r.name)).toEqual(["Ana", "Bo"]);
  });

  it("lists idle first, then light with the least queued first, and leaves the rest out", () => {
    const rows = [
      row("Oz", "OVERLOADED", 6000),
      row("Bal", "BALANCED", 2000),
      row("Lia", "LIGHT", 900),
      row("Lou", "LIGHT", 300),
      row("Ida", "IDLE"),
    ];
    expect(hasRoom(rows).map((r) => r.name)).toEqual(["Ida", "Lou", "Lia"]);
  });
});

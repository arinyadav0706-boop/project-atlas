import { describe, expect, it } from "vitest";
import {
  describe as describeField,
  diffPolicies,
  historyState,
  inForce,
  nextEffectiveFrom,
  scheduled,
  transitionPeriod,
} from "./policy-change";
import type { PolicyValuesDto } from "@/features/timesheets/types/timesheet-admin.types";

// 39 BR-18..BR-25, ADR-0084 §5: the effective-dated policy's date rules.

const base: PolicyValuesDto = {
  timezone: "UTC",
  weekStartDay: 1,
  dueWeekday: 1,
  dueTime: "11:00",
  autoLockOnApproval: true,
  lockAfterDays: null,
  overtimeDailyMinutes: null,
  notesRequired: "NONE",
  defaultBillable: false,
  employeesMayOverrideBillable: true,
  approverRelations: ["REPORTING"],
  approvalMode: "PARALLEL",
};

describe("nextEffectiveFrom (BR-19)", () => {
  it("is the start of the next period under the policy in force", () => {
    // Tue 17 Nov 2026, Monday weeks → Mon 23 Nov.
    expect(nextEffectiveFrom({ effectiveFrom: "2026-10-26", weekStartDay: 1 }, "2026-11-17")).toBe("2026-11-23");
  });

  it("on a period's first day it still waits for the next one", () => {
    expect(nextEffectiveFrom({ effectiveFrom: "2026-10-26", weekStartDay: 1 }, "2026-11-16")).toBe("2026-11-23");
  });

  it("follows the policy's own week start", () => {
    // Sunday weeks: Tue 17 Nov sits in the week of Sun 15 Nov → Sun 22 Nov.
    expect(nextEffectiveFrom({ effectiveFrom: "2026-10-25", weekStartDay: 0 }, "2026-11-17")).toBe("2026-11-22");
  });

  it("never lands inside a transition period the policy in force began with", () => {
    // In force from Wed 18 Nov (a transition start): the next change is a week after it.
    expect(nextEffectiveFrom({ effectiveFrom: "2026-11-18", weekStartDay: 1 }, "2026-11-18")).toBe("2026-11-25");
  });
});

describe("transitionPeriod (BR-23)", () => {
  it("is null when the change starts on a new week start", () => {
    expect(transitionPeriod("2026-11-23", 1)).toBeNull();
  });

  it("bridges a Monday change to Sunday weeks with one 6-day period", () => {
    expect(transitionPeriod("2026-11-23", 0)).toEqual({ start: "2026-11-23", end: "2026-11-28", days: 6 });
  });

  it("bridges a Monday change to Wednesday weeks with one 2-day period", () => {
    expect(transitionPeriod("2026-11-23", 3)).toEqual({ start: "2026-11-23", end: "2026-11-24", days: 2 });
  });
});

describe("inForce / scheduled", () => {
  const live = [
    { id: "b", effectiveFrom: "2026-11-23" },
    { id: "a", effectiveFrom: "2026-10-26" },
  ];

  it("picks the last row starting on or before today", () => {
    expect(inForce(live, "2026-11-17")?.id).toBe("a");
    expect(inForce(live, "2026-11-23")?.id).toBe("b");
    expect(inForce(live, "2026-10-01")).toBeNull();
  });

  it("the scheduled change is the first row after today", () => {
    expect(scheduled(live, "2026-11-17")?.id).toBe("b");
    expect(scheduled(live, "2026-11-23")).toBeNull();
  });
});

describe("historyState (30g)", () => {
  const current = { id: "a", effectiveFrom: "2026-10-26" };
  it("names each row", () => {
    expect(historyState({ id: "x", effectiveFrom: "2026-11-16", cancelled: true }, current, "2026-11-17")).toBe("CANCELLED");
    expect(historyState({ id: "b", effectiveFrom: "2026-11-23", cancelled: false }, current, "2026-11-17")).toBe("SCHEDULED");
    expect(historyState({ id: "a", effectiveFrom: "2026-10-26", cancelled: false }, current, "2026-11-17")).toBe("IN_FORCE");
    expect(historyState({ id: "z", effectiveFrom: "2026-09-28", cancelled: false }, current, "2026-11-17")).toBe("ENDED");
  });
});

describe("diffPolicies / describe", () => {
  it("lists only what changed, in Stitch 30e's words", () => {
    const next = { ...base, timezone: "Asia/Kolkata", lockAfterDays: 30 };
    expect(diffPolicies(base, next, 480)).toEqual([
      { field: "timezone", label: "Time zone", from: "UTC", to: "Asia/Kolkata" },
      { field: "lockAfterDays", label: "Lock weeks older than", from: "Off", to: "30 days" },
    ]);
  });

  it("treats approvers as a set", () => {
    const a = { ...base, approverRelations: ["REPORTING", "PROJECT"] as PolicyValuesDto["approverRelations"] };
    const b = { ...base, approverRelations: ["PROJECT", "REPORTING"] as PolicyValuesDto["approverRelations"] };
    expect(diffPolicies(a, b, 480)).toEqual([]);
  });

  it("reads overtime against the working day", () => {
    expect(describeField("overtimeDailyMinutes", base, 480)).toBe("The working day (8h)");
    expect(describeField("overtimeDailyMinutes", { ...base, overtimeDailyMinutes: 570 }, 480)).toBe("9h 30m");
  });
});

import { describe, expect, it } from "vitest";
import {
  activityInputSchema,
  activityPatchSchema,
  clientInputSchema,
  clientsQuerySchema,
  policyChangeSchema,
} from "./timesheet-admin.schemas";

// 39_timesheet_admin.md §7 (Validation).

const policy = {
  timezone: "Asia/Kolkata",
  weekStartDay: 1,
  dueWeekday: 1,
  dueTime: "11:00",
  autoLockOnApproval: true,
  lockAfterDays: 30,
  overtimeDailyMinutes: null,
  notesRequired: "NONE",
  defaultBillable: false,
  employeesMayOverrideBillable: true,
  approverRelations: ["REPORTING"],
  approvalMode: "PARALLEL",
};

describe("activity schemas", () => {
  it("fills the defaults: inherit billable, visible to all teams", () => {
    expect(activityInputSchema.parse({ name: " Client meeting ", categoryId: "c1" })).toMatchObject({
      name: "Client meeting",
      billable: null,
      visibleToAllTeams: true,
      teamIds: [],
    });
  });

  it("needs a team when not visible to all", () => {
    expect(activityInputSchema.safeParse({ name: "On-call", categoryId: "c1", visibleToAllTeams: false }).success).toBe(false);
    expect(
      activityInputSchema.safeParse({ name: "On-call", categoryId: "c1", visibleToAllTeams: false, teamIds: ["t1"] }).success,
    ).toBe(true);
  });

  it("refuses an empty patch and an unknown move", () => {
    expect(activityPatchSchema.safeParse({}).success).toBe(false);
    expect(activityPatchSchema.safeParse({ move: "sideways" }).success).toBe(false);
    expect(activityPatchSchema.safeParse({ archived: true }).success).toBe(true);
  });
});

describe("client schemas", () => {
  it("accepts only the listed currency codes, no amounts", () => {
    expect(clientInputSchema.safeParse({ name: "Northwind Health", currency: "INR" }).success).toBe(true);
    expect(clientInputSchema.safeParse({ name: "Northwind Health", currency: "XYZ" }).success).toBe(false);
    expect(clientInputSchema.parse({ name: "Northwind Health", currency: "INR" }).defaultBillable).toBe(true);
  });

  it("pages by 25 and caps the page size", () => {
    expect(clientsQuerySchema.parse({}).limit).toBe(25);
    expect(clientsQuerySchema.safeParse({ limit: "500" }).success).toBe(false);
  });
});

describe("policyChangeSchema (BR-20..BR-22)", () => {
  it("accepts a valid change", () => {
    expect(policyChangeSchema.safeParse(policy).success).toBe(true);
  });

  it("refuses an unknown time zone and a malformed deadline", () => {
    expect(policyChangeSchema.safeParse({ ...policy, timezone: "Mars/Olympus" }).success).toBe(false);
    expect(policyChangeSchema.safeParse({ ...policy, dueTime: "25:00" }).success).toBe(false);
  });

  it("needs at least one approver, each once", () => {
    expect(policyChangeSchema.safeParse({ ...policy, approverRelations: [] }).success).toBe(false);
    expect(policyChangeSchema.safeParse({ ...policy, approverRelations: ["REPORTING", "REPORTING"] }).success).toBe(false);
  });

  it("bounds the lock age and the overtime day", () => {
    expect(policyChangeSchema.safeParse({ ...policy, lockAfterDays: 0 }).success).toBe(false);
    expect(policyChangeSchema.safeParse({ ...policy, overtimeDailyMinutes: 1441 }).success).toBe(false);
  });
});

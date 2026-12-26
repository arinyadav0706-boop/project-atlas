import { describe, it, expect } from "vitest";
import {
  createWorkLogSchema,
  isFutureWorkDate,
  updateWorkLogSchema,
  setEstimateSchema,
} from "@/features/time-tracking/validation/work-log.schemas";

const today = new Date().toISOString().slice(0, 10);

describe("createWorkLogSchema", () => {
  it("accepts a valid log", () => {
    const r = createWorkLogSchema.safeParse({ minutes: 90, workDate: today, note: "did x" });
    expect(r.success).toBe(true);
  });
  it("rejects non-positive or >24h minutes", () => {
    expect(createWorkLogSchema.safeParse({ minutes: 0, workDate: today }).success).toBe(false);
    expect(createWorkLogSchema.safeParse({ minutes: 1441, workDate: today }).success).toBe(false);
    expect(createWorkLogSchema.safeParse({ minutes: 1.5, workDate: today }).success).toBe(false);
  });
  // ADR-0095: "the future" needs the organization's today, which the service
  // supplies; the schema checks the shape only.
  it("leaves the future-date rule to the org's today", () => {
    expect(isFutureWorkDate("2026-12-29", "2026-12-29")).toBe(false);
    expect(isFutureWorkDate("2026-12-30", "2026-12-29")).toBe(true);
    expect(isFutureWorkDate("2026-12-28", "2026-12-29")).toBe(false);
  });
  it("rejects a malformed date", () => {
    expect(createWorkLogSchema.safeParse({ minutes: 30, workDate: "07/29/2026" }).success).toBe(false);
  });
  it("rejects an over-long note", () => {
    expect(
      createWorkLogSchema.safeParse({ minutes: 30, workDate: today, note: "x".repeat(1001) }).success,
    ).toBe(false);
  });
});

describe("updateWorkLogSchema", () => {
  it("requires expectedVersion", () => {
    expect(updateWorkLogSchema.safeParse({ minutes: 30, workDate: today }).success).toBe(false);
    expect(
      updateWorkLogSchema.safeParse({ minutes: 30, workDate: today, expectedVersion: 0 }).success,
    ).toBe(true);
  });
});

describe("setEstimateSchema", () => {
  it("accepts a value or null (clear)", () => {
    expect(setEstimateSchema.safeParse({ estimateMinutes: 480 }).success).toBe(true);
    expect(setEstimateSchema.safeParse({ estimateMinutes: null }).success).toBe(true);
    expect(setEstimateSchema.safeParse({ estimateMinutes: 0 }).success).toBe(true);
  });
  it("rejects negative or absurd estimates", () => {
    expect(setEstimateSchema.safeParse({ estimateMinutes: -1 }).success).toBe(false);
    expect(setEstimateSchema.safeParse({ estimateMinutes: 100001 }).success).toBe(false);
  });
});

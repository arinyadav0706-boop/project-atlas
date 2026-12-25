import { describe, expect, it } from "vitest";
import {
  queryObject,
  timeReportExportQuerySchema,
  timeReportItemsQuerySchema,
  timeReportQuerySchema,
} from "@/features/timesheets/validation/time-report.schemas";

// 36_time_reports v2 §7.

describe("timeReportQuerySchema", () => {
  it("defaults counts, page and limit; dates are optional together", () => {
    expect(timeReportQuerySchema.parse({})).toEqual({ counts: "all", page: 1, limit: 25 });
    expect(timeReportQuerySchema.safeParse({ from: "2026-10-01" }).success).toBe(false);
  });

  it("refuses an inverted or over-long range with the reason (BR-1)", () => {
    const inverted = timeReportQuerySchema.safeParse({ from: "2026-10-31", to: "2026-10-01" });
    expect(inverted.success).toBe(false);
    const long = timeReportQuerySchema.safeParse({ from: "2026-01-01", to: "2027-01-02" });
    expect(long.success || long.error.issues[0]?.message).toBe("A report covers at most 366 days. Choose a shorter period.");
    expect(timeReportQuerySchema.safeParse({ from: "2026-02-30", to: "2026-03-01" }).success).toBe(false);
  });

  it("team needs a teamId, person a userId; me and everyone take neither", () => {
    expect(timeReportQuerySchema.safeParse({ scope: "team" }).success).toBe(false);
    expect(timeReportQuerySchema.safeParse({ scope: "person" }).success).toBe(false);
    expect(timeReportQuerySchema.safeParse({ scope: "everyone", teamId: "t1" }).success).toBe(false);
    expect(timeReportQuerySchema.safeParse({ scope: "team", teamId: "t1" }).success).toBe(true);
  });

  it("limit is one of 10/25/50/100; enums are closed", () => {
    expect(timeReportQuerySchema.safeParse({ limit: "50" }).success).toBe(true);
    expect(timeReportQuerySchema.safeParse({ limit: "30" }).success).toBe(false);
    expect(timeReportQuerySchema.safeParse({ counts: "draft" }).success).toBe(false);
    expect(timeReportQuerySchema.safeParse({ groupBy: "team" }).success).toBe(false);
  });

  it("export needs a kind; items need a person", () => {
    expect(timeReportExportQuerySchema.safeParse({}).success).toBe(false);
    expect(timeReportExportQuerySchema.parse({ kind: "detail" }).kind).toBe("detail");
    expect(timeReportItemsQuerySchema.safeParse({}).success).toBe(false);
    expect(timeReportItemsQuerySchema.parse({ userId: "u1" })).toEqual({ userId: "u1", counts: "all", limit: 25 });
  });

  it("empty query values read as absent", () => {
    expect(queryObject(new URLSearchParams("teamId=&scope=me"))).toEqual({ scope: "me" });
  });
});

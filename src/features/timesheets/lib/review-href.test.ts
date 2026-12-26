import { describe, expect, it } from "vitest";
import { reviewBack, reviewHref } from "./review-href";

// 38_timesheet_approvals BR-19 (audit T-9): the review returns to the list it
// came from, and `back` can never send anyone off the timesheet lists.

describe("review links", () => {
  it("carries the list it was opened from, filters included", () => {
    expect(reviewHref("t1", "/timesheets/approvals?week=2026-11-16&person=u1")).toBe(
      "/timesheets?timesheet=t1&back=%2Ftimesheets%2Fapprovals%3Fweek%3D2026-11-16%26person%3Du1",
    );
    expect(reviewHref("t1")).toBe("/timesheets?timesheet=t1");
  });

  it("names the list for the breadcrumb", () => {
    expect(reviewBack("/timesheets/team?period=2026-11-16")).toEqual({ label: "Team", href: "/timesheets/team?period=2026-11-16" });
    expect(reviewBack("/timesheets/approvals")).toEqual({ label: "Approvals", href: "/timesheets/approvals" });
  });

  it("refuses anywhere else — no open redirect", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/timesheets/reports", "/timesheets/approvalsX", "/timesheets/team#x", undefined, ""]) {
      expect(reviewBack(bad)).toBeNull();
      expect(reviewHref("t1", bad ?? undefined)).toBe("/timesheets?timesheet=t1");
    }
  });
});

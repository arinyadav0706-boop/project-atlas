import { describe, expect, it } from "vitest";
import { auditRange, isTimeZone, startOfDayIn } from "./audit-range";

describe("the audit From–To range (ADR-0081 §4)", () => {
  it("reads a day in the viewer's zone", () => {
    expect(startOfDayIn("2026-11-17", "Asia/Kolkata").toISOString()).toBe("2026-11-16T18:30:00.000Z");
    expect(startOfDayIn("2026-11-17", "UTC").toISOString()).toBe("2026-11-17T00:00:00.000Z");
  });

  it("finds the day's start across a DST change", () => {
    // New York leaves DST on Sun 1 Nov 2026; that day starts at 04:00Z.
    expect(startOfDayIn("2026-11-01", "America/New_York").toISOString()).toBe("2026-11-01T04:00:00.000Z");
    expect(startOfDayIn("2026-11-02", "America/New_York").toISOString()).toBe("2026-11-02T05:00:00.000Z");
  });

  it("includes the whole of a day `to`", () => {
    const range = auditRange({ from: "2026-11-01", to: "2026-11-17", tz: "Asia/Kolkata" });
    expect(range.from?.toISOString()).toBe("2026-10-31T18:30:00.000Z");
    expect(range.before?.toISOString()).toBe("2026-11-17T18:30:00.000Z");
    expect(range.to).toBeUndefined();
  });

  it("rolls over a month end", () => {
    expect(auditRange({ to: "2026-11-30" }).before?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("takes a date-time as given, inclusive, as the API always did", () => {
    const range = auditRange({ from: "2026-11-17T10:00:00Z", to: "2026-11-17T12:00:00Z" });
    expect(range.from?.toISOString()).toBe("2026-11-17T10:00:00.000Z");
    expect(range.to?.toISOString()).toBe("2026-11-17T12:00:00.000Z");
    expect(range.before).toBeUndefined();
  });

  it("falls back to UTC for an unknown zone", () => {
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(auditRange({ from: "2026-11-17", tz: "Mars/Olympus" }).from?.toISOString()).toBe(
      "2026-11-17T00:00:00.000Z",
    );
  });
});

import { describe, expect, it } from "vitest";
import { dayBounds, dayStart, isIsoDay, orgDay, safeTimeZone, shiftDay } from "@/shared/lib/org-day";

describe("org-day (ADR-0093 §2)", () => {
  it("reads today in the organization's zone, not UTC", () => {
    // 19:30 UTC on the 27th is 01:00 on the 28th in India.
    const now = new Date("2026-12-27T19:30:00Z");
    expect(orgDay("UTC", now)).toBe("2026-12-27");
    expect(orgDay("Asia/Kolkata", now)).toBe("2026-12-28");
    expect(orgDay("America/Los_Angeles", now)).toBe("2026-12-27");
  });

  it("falls back to UTC without a zone or with one Intl does not know", () => {
    const now = new Date("2026-12-27T23:00:00Z");
    expect(orgDay(null, now)).toBe("2026-12-27");
    expect(orgDay("Mars/Olympus", now)).toBe("2026-12-27");
    expect(safeTimeZone("Mars/Olympus")).toBe("UTC");
    expect(safeTimeZone("Asia/Kolkata")).toBe("Asia/Kolkata");
  });

  it("shifts across month and year ends", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("validates real calendar dates only", () => {
    expect(isIsoDay("2026-12-27")).toBe(true);
    expect(isIsoDay("2026-02-30")).toBe(false);
    expect(isIsoDay("27-12-2026")).toBe(false);
    expect(isIsoDay("today")).toBe(false);
  });

  it("starts a day at local midnight", () => {
    expect(dayStart("2026-12-28", "Asia/Kolkata").toISOString()).toBe("2026-12-27T18:30:00.000Z");
    expect(dayStart("2026-12-28", "UTC").toISOString()).toBe("2026-12-28T00:00:00.000Z");
  });

  it("makes a DST day 23 or 25 hours long", () => {
    const spring = dayBounds("2026-03-08", "America/New_York");
    expect(spring.start.toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect((spring.end.getTime() - spring.start.getTime()) / 3_600_000).toBe(23);
    const autumn = dayBounds("2026-11-01", "America/New_York");
    expect((autumn.end.getTime() - autumn.start.getTime()) / 3_600_000).toBe(25);
  });
});

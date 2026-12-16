import { describe, expect, it } from "vitest";
import { runDate } from "./run-date";

const now = Date.parse("2026-11-17T06:30:00Z");

describe("runDate (Stitch 23d)", () => {
  it("writes the schedule's own local time", () => {
    // 03:30 UTC is 09:00 in Kolkata.
    expect(runDate("2026-11-23T03:30:00Z", "Asia/Kolkata", now)).toBe("Mon Nov 23, 09:00");
  });
  it("adds the year only outside this one", () => {
    expect(runDate("2027-02-15T04:30:00Z", "Asia/Kolkata", now)).toBe("Mon Feb 15 2027, 10:00");
  });
  it("is the same instant in another zone", () => {
    expect(runDate("2026-11-23T03:30:00Z", "UTC", now)).toBe("Mon Nov 23, 03:30");
  });
});

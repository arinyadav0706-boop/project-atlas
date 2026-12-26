import { describe, expect, it } from "vitest";
import { localToday } from "./day";

// Built from local clock parts, so these hold in any time zone the suite runs
// in — the point of localToday (audit P-20).
describe("localToday", () => {
  it("is the local calendar day just after midnight, where UTC is still yesterday east of Greenwich", () => {
    expect(localToday(new Date(2026, 11, 26, 0, 30)).toISOString()).toBe("2026-12-26T00:00:00.000Z");
  });

  it("is the same day just before midnight, where UTC is already tomorrow west of Greenwich", () => {
    expect(localToday(new Date(2026, 11, 26, 23, 59)).toISOString()).toBe("2026-12-26T00:00:00.000Z");
  });

  it("crosses month and year ends on the local clock", () => {
    expect(localToday(new Date(2027, 0, 1, 0, 5)).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

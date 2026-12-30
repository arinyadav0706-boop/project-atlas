import { describe, expect, it } from "vitest";
import { resolvedDay } from "./resolved-day";

describe("resolvedDay", () => {
  it("is null while the issue is open", () => {
    expect(resolvedDay(null, "Asia/Kolkata")).toBeNull();
    expect(resolvedDay(undefined, "Asia/Kolkata")).toBeNull();
  });

  it("is the organization's day, not the UTC one", () => {
    // 20:00 UTC on the 21st is 01:30 on the 22nd in Kolkata, and still the
    // 21st in New York.
    expect(resolvedDay("2026-12-21T20:00:00.000Z", "Asia/Kolkata")).toBe("2026-12-22");
    expect(resolvedDay("2026-12-21T20:00:00.000Z", "America/New_York")).toBe("2026-12-21");
    expect(resolvedDay("2026-12-21T20:00:00.000Z", "UTC")).toBe("2026-12-21");
  });

  it("falls back to UTC for a zone it doesn't know, and ignores a broken instant", () => {
    expect(resolvedDay("2026-12-21T20:00:00.000Z", "Not/AZone")).toBe("2026-12-21");
    expect(resolvedDay("not a date", "UTC")).toBeNull();
  });
});

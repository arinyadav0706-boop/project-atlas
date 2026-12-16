import { describe, expect, it } from "vitest";
import { relativeTime } from "./relative-time";

const NOW = Date.parse("2026-10-23T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("relativeTime", () => {
  it("steps from just now through minutes, hours and days", () => {
    expect(relativeTime(ago(20_000), NOW)).toBe("just now");
    expect(relativeTime(ago(5 * 60_000), NOW)).toBe("5m ago");
    expect(relativeTime(ago(3 * 3_600_000), NOW)).toBe("3h ago");
    expect(relativeTime(ago(2 * 86_400_000), NOW)).toBe("2d ago");
  });

  it("falls back to a short month and day after a week", () => {
    expect(relativeTime("2026-10-13T12:00:00Z", NOW)).toBe("Oct 13");
  });

  it("adds the year when the date is from another year", () => {
    expect(relativeTime("2025-11-13T12:00:00Z", NOW)).toBe("Nov 13, 2025");
  });
});

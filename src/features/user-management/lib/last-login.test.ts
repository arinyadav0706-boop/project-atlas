import { describe, expect, it } from "vitest";
import { lastLoginLabel } from "./last-login";

describe("lastLoginLabel", () => {
  const now = new Date(2026, 10, 17, 15, 0); // Tue Nov 17 2026, local

  it("says Never for someone who hasn't signed in", () => {
    expect(lastLoginLabel(null, now)).toBe("Never");
  });

  it("says Today for any time on the reader's today", () => {
    expect(lastLoginLabel(new Date(2026, 10, 17, 0, 5).toISOString(), now)).toBe("Today");
  });

  it("writes weekday, month and day for an earlier date this year", () => {
    expect(lastLoginLabel(new Date(2026, 10, 16, 23, 59).toISOString(), now)).toBe("Mon Nov 16");
    expect(lastLoginLabel(new Date(2026, 10, 12, 9).toISOString(), now)).toBe("Thu Nov 12");
  });

  it("adds the year for another year", () => {
    expect(lastLoginLabel(new Date(2025, 11, 31, 9).toISOString(), now)).toBe("Wed Dec 31 2025");
  });
});

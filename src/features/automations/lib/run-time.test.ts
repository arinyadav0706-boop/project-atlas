import { describe, expect, it } from "vitest";
import { runTime } from "./run-time";

// Local-time constructors, so the test holds in any time zone.
const now = new Date(2026, 10, 17, 12, 0).getTime(); // Tue Nov 17 2026
const at = (...args: [number, number, number, number, number]) =>
  new Date(...args).toISOString();

describe("runTime (Stitch 23)", () => {
  it("shows only the time today", () => {
    expect(runTime(at(2026, 10, 17, 10, 18), now, "list")).toBe("10:18");
  });
  it("adds the weekday within the week", () => {
    expect(runTime(at(2026, 10, 16, 15, 2), now, "list")).toBe("Mon 15:02");
    expect(runTime(at(2026, 10, 13, 16, 40), now, "log")).toBe("Fri 16:40");
  });
  it("shows the date after a week, with the time in the log", () => {
    expect(runTime(at(2026, 10, 2, 9, 0), now, "list")).toBe("Nov 2");
    expect(runTime(at(2026, 10, 5, 11, 5), now, "log")).toBe("Thu Nov 5 11:05");
  });
  it("adds the year outside this one", () => {
    expect(runTime(at(2025, 11, 30, 8, 0), now, "list")).toBe("Dec 30 2025");
  });
});

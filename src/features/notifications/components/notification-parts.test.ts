import { describe, expect, it } from "vitest";
import { dayGroup, projectLetters, timeLabel } from "./notification-parts";

// Wednesday 16 Dec 2026, 18:00 local.
const now = new Date(2026, 11, 16, 18, 0);
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();

describe("dayGroup and timeLabel (Stitch 04)", () => {
  it("groups by the reader's own day, weeks starting Monday", () => {
    expect(dayGroup(at(16, 17, 48), now)).toBe("Today");
    expect(dayGroup(at(15, 23, 59), now)).toBe("Yesterday");
    expect(dayGroup(at(14, 9), now)).toBe("Earlier this week");
    expect(dayGroup(at(13, 9), now)).toBe("Earlier");
  });

  it("labels times as Stitch draws them", () => {
    expect(timeLabel(at(16, 17, 48), now)).toBe("12m");
    expect(timeLabel(at(16, 15, 30), now)).toBe("2h");
    expect(timeLabel(at(15, 18, 10), now)).toBe("Yesterday 6:10 PM");
    expect(timeLabel(at(15, 18, 10), now, true)).toBe("Yesterday");
    expect(timeLabel(at(14, 9), now)).toBe("Mon");
    expect(timeLabel(at(3, 9), now)).toBe("Dec 3");
  });

  it("takes a project tile's letters from its unique key", () => {
    expect(projectLetters("VWP")).toBe("VW");
    expect(projectLetters("")).toBe("?");
  });
});

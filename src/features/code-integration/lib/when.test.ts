import { describe, expect, it } from "vitest";
import { ago, lastRunTotal, until } from "./when";

const now = new Date(2026, 10, 17, 12, 0);
const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).toISOString();

describe("Code screen times (Stitch 25f/25h)", () => {
  it("says how long ago", () => {
    expect(ago(at(17, 11, 59), now)).toBe("1 min ago");
    expect(ago(at(17, 11, 57), now)).toBe("3 min ago");
    expect(ago(at(17, 8), now)).toBe("4 h ago");
    expect(ago(at(16, 20), now)).toBe("yesterday");
    expect(ago(at(14, 9), now)).toBe("3 days ago");
    expect(ago(at(2, 9), now)).toBe("Nov 2");
    expect(ago(new Date(2025, 0, 2).toISOString(), now)).toBe("Jan 2 2025");
  });

  it("says when a paused run resumes", () => {
    expect(until(at(17, 12, 42), now)).toBe("in 42m");
    expect(until(at(17, 14, 5), now)).toBe("at 14:05");
    expect(until(null, now)).toBe("shortly");
    expect(until(at(17, 11), now)).toBe("any moment");
  });

  it("sums each repository's latest finished run", () => {
    expect(
      lastRunTotal([
        { status: "SUCCEEDED", scanned: 412, linked: 131, finishedAt: at(16, 9) },
        { status: "SUCCEEDED", scanned: 828, linked: 255, finishedAt: at(16, 10) },
        { status: "PAUSED", scanned: 50, linked: 118, finishedAt: null },
      ]),
    ).toEqual({ scanned: 1240, linked: 386, at: at(16, 10) });
    expect(lastRunTotal([{ status: "QUEUED", scanned: 0, linked: 0, finishedAt: null }])).toBeNull();
  });
});

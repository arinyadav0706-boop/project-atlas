import { describe, expect, it } from "vitest";
import { auditDiff, auditWhen, rangeLabel } from "./audit-view";

describe("audit row helpers (Stitch 25d/25e)", () => {
  // Tue 17 Nov 2026, local time.
  const now = new Date(2026, 10, 17, 12, 0);

  it("says Today, then the weekday, then the date", () => {
    expect(auditWhen(new Date(2026, 10, 17, 10, 24).toISOString(), now)).toBe("Today 10:24");
    expect(auditWhen(new Date(2026, 10, 16, 14, 5).toISOString(), now)).toBe("Mon 14:05");
    expect(auditWhen(new Date(2026, 10, 13, 17, 20).toISOString(), now)).toBe("Fri 17:20");
    expect(auditWhen(new Date(2026, 10, 3, 9, 12).toISOString(), now)).toBe("Nov 3 09:12");
    expect(auditWhen(new Date(2025, 10, 3, 9, 12).toISOString(), now)).toBe("Nov 3 2025");
  });

  it("diffs only what changed, a key per line", () => {
    expect(auditDiff({ orgRole: "MEMBER", name: "R" }, { orgRole: "ADMIN", name: "R" })).toEqual({
      before: ['"orgRole": "MEMBER"'],
      after: ['"orgRole": "ADMIN"'],
    });
  });

  it("shows a create's after and a delete's before in full", () => {
    expect(auditDiff(null, { name: "Platform" })).toEqual({ before: [], after: ['"name": "Platform"'] });
    expect(auditDiff({ key: "PL", name: "Platform" }, null)).toEqual({
      before: ['"key": "PL"', '"name": "Platform"'],
      after: [],
    });
    expect(auditDiff(null, null)).toEqual({ before: [], after: [] });
  });

  it("labels the date range", () => {
    expect(rangeLabel("", "")).toBe("From – To");
    expect(rangeLabel("2026-11-01", "2026-11-17")).toBe("Nov 1 – Nov 17");
    expect(rangeLabel("2026-11-17", "2026-11-17")).toBe("Nov 17");
    expect(rangeLabel("2026-11-01", "")).toBe("From Nov 1");
    expect(rangeLabel("", "2026-11-17")).toBe("Until Nov 17");
  });
});

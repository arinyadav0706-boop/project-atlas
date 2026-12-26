import { describe, expect, it } from "vitest";
import { carryFromLabel, carryOverPrompt, dayLabel, dueLabel, progressLabel } from "@/features/my-day/lib/my-day-display";

describe("My Day labels", () => {
  it("names the day without shifting it", () => {
    expect(dayLabel("2026-12-27")).toBe("Sun, 27 Dec");
  });

  it("says where a carry-over comes from", () => {
    expect(carryFromLabel("2026-12-26", "2026-12-27")).toBe("from yesterday");
    // Monday after a weekend: Friday's plan.
    expect(carryFromLabel("2026-12-25", "2026-12-28")).toBe("from Friday");
    expect(carryFromLabel("2026-12-18", "2026-12-27")).toBe("from 18 Dec");
    expect(carryOverPrompt(3, "2026-12-26", "2026-12-27")).toBe("Carry over 3 from yesterday?");
    expect(carryOverPrompt(2, "2026-12-25", "2026-12-28")).toBe("Carry over 2 from Friday?");
  });

  it("counts progress and due dates", () => {
    expect(progressLabel(3, 5)).toBe("3 of 5 done");
    expect(dueLabel("2026-12-27", "2026-12-27")).toBe("Today");
    expect(dueLabel("2026-12-20", "2026-12-27")).toBe("Dec 20");
  });
});

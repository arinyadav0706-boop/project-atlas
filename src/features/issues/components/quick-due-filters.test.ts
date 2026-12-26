import { describe, expect, it } from "vitest";
import { hasQuickDue, toggleQuickDue } from "./quick-due-filters";

describe("quick due windows (04_issues BR-19)", () => {
  it("sets the window and drops any exact due days", () => {
    expect(toggleQuickDue({ dueFrom: "2026-12-01", dueTo: "2026-12-02", priority: "HIGH" }, "TODAY")).toEqual({
      due: "TODAY",
      priority: "HIGH",
    });
  });

  it("turns off the window that is on, and swaps one window for another", () => {
    expect(toggleQuickDue({ due: "TODAY" }, "TODAY")).toEqual({});
    expect(toggleQuickDue({ due: "TODAY" }, "OVERDUE")).toEqual({ due: "OVERDUE" });
  });

  it("knows which due constraints are quick ones", () => {
    expect(hasQuickDue({ due: "THIS_WEEK" })).toBe(true);
    expect(hasQuickDue({ due: "NONE" })).toBe(false);
    expect(hasQuickDue({})).toBe(false);
  });
});

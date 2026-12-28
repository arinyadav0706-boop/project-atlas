import { describe, expect, it } from "vitest";
import { chartKeyAction } from "./chart-keys";

describe("chartKeyAction", () => {
  it("starts at the first datum going right and the last going left", () => {
    expect(chartKeyAction("ArrowRight", null, 5)).toEqual({ kind: "move", index: 0 });
    expect(chartKeyAction("ArrowLeft", null, 5)).toEqual({ kind: "move", index: 4 });
  });

  it("moves one datum at a time and stops at the ends", () => {
    expect(chartKeyAction("ArrowRight", 2, 5)).toEqual({ kind: "move", index: 3 });
    expect(chartKeyAction("ArrowRight", 4, 5)).toEqual({ kind: "move", index: 4 });
    expect(chartKeyAction("ArrowLeft", 0, 5)).toEqual({ kind: "move", index: 0 });
    expect(chartKeyAction("Home", 3, 5)).toEqual({ kind: "move", index: 0 });
    expect(chartKeyAction("End", 1, 5)).toEqual({ kind: "move", index: 4 });
  });

  it("opens the datum under the cursor, and only once there is one", () => {
    expect(chartKeyAction("Enter", 3, 5)).toEqual({ kind: "select", index: 3 });
    expect(chartKeyAction(" ", 3, 5)).toEqual({ kind: "select", index: 3 });
    expect(chartKeyAction("Enter", null, 5)).toEqual({ kind: "move", index: 0 });
  });

  it("leaves other keys to the browser", () => {
    expect(chartKeyAction("Tab", 1, 5)).toBeNull();
    expect(chartKeyAction("a", 1, 5)).toBeNull();
    expect(chartKeyAction("Escape", null, 5)).toBeNull();
    expect(chartKeyAction("Escape", 2, 5)).toEqual({ kind: "leave" });
    expect(chartKeyAction("ArrowRight", null, 0)).toBeNull();
  });
});

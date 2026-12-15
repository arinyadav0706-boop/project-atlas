import { describe, expect, it } from "vitest";
import { summaryView } from "./summary";

const of = (estimateMinutes: number | null, loggedMinutes: number) =>
  summaryView({
    estimateMinutes,
    loggedMinutes,
    remainingMinutes: estimateMinutes === null ? null : estimateMinutes - loggedMinutes,
  });

describe("summaryView", () => {
  it("matches the approved card: 6h 30m of 8h is 81% used, 19% left", () => {
    expect(of(480, 390)).toEqual({
      hasEstimate: true,
      over: false,
      usedPercent: 81,
      barPercent: 81,
      leftPercent: 19,
    });
  });

  it("caps the bar at 100 but keeps the real share when over", () => {
    const v = of(60, 90);
    expect(v).toMatchObject({
      over: true,
      usedPercent: 150,
      barPercent: 100,
      leftPercent: 0,
    });
  });

  it("has no share without an estimate", () => {
    expect(of(null, 30)).toMatchObject({
      hasEstimate: false,
      over: false,
      barPercent: 0,
    });
  });

  it("treats an estimate of 0 with time logged as over, without dividing by zero", () => {
    expect(of(0, 15)).toMatchObject({ hasEstimate: false, over: true, barPercent: 100 });
    expect(of(0, 0)).toMatchObject({ hasEstimate: false, over: false, barPercent: 0 });
  });
});

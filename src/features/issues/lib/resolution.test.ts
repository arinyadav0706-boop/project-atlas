import { describe, expect, it } from "vitest";
import { resolutionWrite } from "./resolution";

const NOW = new Date("2026-12-27T09:00:00.000Z");

describe("resolutionWrite (04_issues BR-16)", () => {
  it("stamps an issue entering Done from any other category, or created there", () => {
    expect(resolutionWrite("TODO", "DONE", NOW)).toEqual({ resolvedAt: NOW });
    expect(resolutionWrite("IN_PROGRESS", "DONE", NOW)).toEqual({ resolvedAt: NOW });
    expect(resolutionWrite("IN_REVIEW", "DONE", NOW)).toEqual({ resolvedAt: NOW });
    expect(resolutionWrite(null, "DONE", NOW)).toEqual({ resolvedAt: NOW });
  });

  it("keeps the first finish on a move between two Done statuses", () => {
    expect(resolutionWrite("DONE", "DONE", NOW)).toEqual({});
  });

  it("clears it on leaving Done, and keeps it clear between open categories", () => {
    expect(resolutionWrite("DONE", "IN_REVIEW", NOW)).toEqual({ resolvedAt: null });
    expect(resolutionWrite("TODO", "IN_PROGRESS", NOW)).toEqual({ resolvedAt: null });
    expect(resolutionWrite(null, "TODO", NOW)).toEqual({ resolvedAt: null });
  });
});

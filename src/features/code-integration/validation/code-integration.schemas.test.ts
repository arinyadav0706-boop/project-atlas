import { describe, expect, it } from "vitest";
import { updateConnectionSchema } from "./code-integration.schemas";

describe("updating a connection (ADR-0081 §5)", () => {
  it("takes a backfill window of 1–1825 days", () => {
    expect(updateConnectionSchema.parse({ backfillDays: 90 })).toEqual({ backfillDays: 90 });
    expect(updateConnectionSchema.safeParse({ backfillDays: 0 }).success).toBe(false);
    expect(updateConnectionSchema.safeParse({ backfillDays: 1826 }).success).toBe(false);
    expect(updateConnectionSchema.safeParse({ backfillDays: 30.5 }).success).toBe(false);
  });

  it("still refuses an empty or unknown change", () => {
    expect(updateConnectionSchema.safeParse({}).success).toBe(false);
    expect(updateConnectionSchema.safeParse({ secret: "x" }).success).toBe(false);
  });
});

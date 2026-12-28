import { describe, expect, it } from "vitest";
import {
  MY_DAY_LIMIT,
  addMyDayItemSchema,
  carryOverSchema,
  myDayDateSchema,
  reorderMyDaySchema,
  tickMyDayItemSchema,
} from "@/features/my-day/validation/my-day.schemas";

describe("My Day schemas", () => {
  it("refuses a NUL in any id, rather than letting it reach Postgres", () => {
    expect(addMyDayItemSchema.safeParse({ issueId: "a\u0000b" }).success).toBe(false);
    expect(reorderMyDaySchema.safeParse({ itemIds: ["a", "b\u0000"] }).success).toBe(false);
    expect(carryOverSchema.safeParse({ issueIds: ["\u0000"] }).success).toBe(false);
  });

  it("takes today or a real date", () => {
    expect(myDayDateSchema.safeParse("today").success).toBe(true);
    expect(myDayDateSchema.safeParse("2026-12-27").success).toBe(true);
    expect(myDayDateSchema.safeParse("2026-13-01").success).toBe(false);
    expect(myDayDateSchema.safeParse("yesterday").success).toBe(false);
  });

  it("adds one issue and nothing else", () => {
    expect(addMyDayItemSchema.safeParse({ issueId: "i1" }).success).toBe(true);
    expect(addMyDayItemSchema.safeParse({ issueId: "" }).success).toBe(false);
    // No way to name another person's plan (BR-12).
    expect(addMyDayItemSchema.safeParse({ issueId: "i1", userId: "u2" }).success).toBe(false);
  });

  it("reorders unique ids within the cap", () => {
    expect(reorderMyDaySchema.safeParse({ itemIds: ["a", "b"] }).success).toBe(true);
    expect(reorderMyDaySchema.safeParse({ itemIds: ["a", "a"] }).success).toBe(false);
    expect(reorderMyDaySchema.safeParse({ itemIds: [] }).success).toBe(false);
    const tooMany = Array.from({ length: MY_DAY_LIMIT + 1 }, (_, i) => `i${i}`);
    expect(reorderMyDaySchema.safeParse({ itemIds: tooMany }).success).toBe(false);
  });

  it("ticks with a boolean and carries over all or some", () => {
    expect(tickMyDayItemSchema.safeParse({ done: true }).success).toBe(true);
    expect(tickMyDayItemSchema.safeParse({ done: "yes" }).success).toBe(false);
    expect(carryOverSchema.safeParse({}).success).toBe(true);
    expect(carryOverSchema.safeParse({ issueIds: ["a"] }).success).toBe(true);
    expect(carryOverSchema.safeParse({ issueIds: ["a", "a"] }).success).toBe(false);
  });
});

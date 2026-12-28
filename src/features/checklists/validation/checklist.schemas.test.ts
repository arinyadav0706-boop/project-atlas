import { describe, expect, it } from "vitest";
import {
  MAX_CHECKLIST_TEXT,
  checklistTextSchema,
  moveChecklistItemSchema,
  updateChecklistItemSchema,
} from "./checklist.schemas";

// 41_checklists §7.

describe("checklistTextSchema (BR-4)", () => {
  it("trims, and folds line breaks from a paste into spaces", () => {
    expect(checklistTextSchema.parse("  Write tests  ")).toBe("Write tests");
    expect(checklistTextSchema.parse("Write\n  tests\r\nfirst")).toBe("Write tests first");
  });

  it("refuses a NUL byte, which Postgres text can't store", () => {
    const result = checklistTextSchema.safeParse("a\u0000b");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/NUL/);
  });

  it("refuses blank and over-long text", () => {
    expect(checklistTextSchema.safeParse("   ").success).toBe(false);
    expect(checklistTextSchema.safeParse("\n\n").success).toBe(false);
    expect(checklistTextSchema.safeParse("x".repeat(MAX_CHECKLIST_TEXT)).success).toBe(true);
    expect(checklistTextSchema.safeParse("x".repeat(MAX_CHECKLIST_TEXT + 1)).success).toBe(false);
  });
});

describe("updateChecklistItemSchema", () => {
  it("needs text, done, or both", () => {
    expect(updateChecklistItemSchema.safeParse({}).success).toBe(false);
    expect(updateChecklistItemSchema.parse({ done: true })).toEqual({ done: true });
    expect(updateChecklistItemSchema.parse({ text: " New " })).toEqual({ text: "New" });
  });
});

describe("moveChecklistItemSchema (BR-7)", () => {
  it("takes a non-negative whole index", () => {
    expect(moveChecklistItemSchema.parse({ toIndex: 0 })).toEqual({ toIndex: 0 });
    expect(moveChecklistItemSchema.safeParse({ toIndex: -1 }).success).toBe(false);
    expect(moveChecklistItemSchema.safeParse({ toIndex: 1.5 }).success).toBe(false);
  });
});

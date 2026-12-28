import { describe, expect, it } from "vitest";
import {
  MAX_CHECKLIST_ITEMS,
  MAX_CHECKLIST_TEXT,
  checklistTextSchema,
  createChecklistItemsSchema,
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

describe("createChecklistItemsSchema (SUB-11)", () => {
  it("applies the item rule to every line and names the line that fails", () => {
    expect(createChecklistItemsSchema.parse({ texts: [" a ", "b"] }).texts).toEqual(["a", "b"]);
    const result = createChecklistItemsSchema.safeParse({ texts: ["a", "b\u0000"] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["texts", 1]);
  });

  it("needs one line and allows no more than a whole checklist", () => {
    expect(createChecklistItemsSchema.safeParse({ texts: [] }).success).toBe(false);
    expect(createChecklistItemsSchema.safeParse({ texts: Array(MAX_CHECKLIST_ITEMS).fill("x") }).success).toBe(true);
    expect(createChecklistItemsSchema.safeParse({ texts: Array(MAX_CHECKLIST_ITEMS + 1).fill("x") }).success).toBe(false);
  });
});

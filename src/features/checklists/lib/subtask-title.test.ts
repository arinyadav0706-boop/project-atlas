import { describe, expect, it } from "vitest";
import { SUBTASK_TITLE_MAX, subtaskFromText } from "./subtask-title";
import { createSubtaskSchema } from "@/features/issues/validation/issue.schemas";

// 41_checklists BR-9: nothing the person wrote is lost in a conversion.

describe("subtaskFromText", () => {
  it("uses short text as the title, with no description", () => {
    expect(subtaskFromText("Write tests")).toEqual({ title: "Write tests" });
    const exact = "x".repeat(SUBTASK_TITLE_MAX);
    expect(subtaskFromText(exact)).toEqual({ title: exact });
  });

  it("cuts long text at a word and keeps all of it in the description", () => {
    const text = `${"word ".repeat(60)}end`;
    const { title, description } = subtaskFromText(text);
    expect(title.length).toBeLessThanOrEqual(SUBTASK_TITLE_MAX);
    expect(title.endsWith("word…")).toBe(true);
    expect(description).toBe(text);
  });

  it("cuts one very long word where it stands", () => {
    const text = "x".repeat(300);
    const { title, description } = subtaskFromText(text);
    expect(title).toBe(`${"x".repeat(SUBTASK_TITLE_MAX - 1)}…`);
    expect(description).toBe(text);
  });

  it("never cuts an emoji in half, and the title passes the issue title rule", () => {
    // 198 units, then emoji (2 units each): a cut at 199 units would land
    // inside the first one.
    const text = `${"x".repeat(198)}${"😀".repeat(10)}`;
    const { title } = subtaskFromText(text);
    expect(title).toBe(`${"x".repeat(198)}…`);
    expect(title.isWellFormed()).toBe(true);
    expect(createSubtaskSchema.safeParse({ title, priority: "MEDIUM" }).success).toBe(true);

    const emoji = "😀".repeat(150);
    const cut = subtaskFromText(emoji).title;
    expect(cut.isWellFormed()).toBe(true);
    expect(cut).toBe(`${"😀".repeat(99)}…`);
    expect(createSubtaskSchema.safeParse({ title: cut, priority: "MEDIUM" }).success).toBe(true);
  });
});

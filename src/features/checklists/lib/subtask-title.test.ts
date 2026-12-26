import { describe, expect, it } from "vitest";
import { SUBTASK_TITLE_MAX, subtaskFromText } from "./subtask-title";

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
});

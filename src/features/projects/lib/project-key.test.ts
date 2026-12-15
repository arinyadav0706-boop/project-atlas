import { describe, expect, it } from "vitest";
import { suggestProjectKey } from "@/features/projects/lib/project-key";
import { createProjectSchema } from "@/features/projects/validation/project.schemas";

describe("suggestProjectKey", () => {
  it.each([
    ["Engineering", "ENG"],
    ["Design System", "DS"],
    ["Research and Development", "RD"],
    ["The Quick Brown Fox Jumps Over", "QBFJ"],
    ["  mobile   app ", "MA"],
    ["Équipe Données", "ED"],
    ["2026 Audit", "AUD"],
    ["3D Printing", "PRI"],
    ["QA", "QA"],
    ["Billing (v2)", "BV"],
  ])("%s → %s", (name, key) => {
    expect(suggestProjectKey(name)).toBe(key);
  });

  it.each(["", "   ", "A", "2026", "!!!", "データ"])("has nothing to suggest for %j", (name) => {
    expect(suggestProjectKey(name)).toBe("");
  });

  it("only ever suggests a key the form accepts", () => {
    for (const name of ["Engineering", "Design System", "3D Printing", "R2 D2 C3", "x-ray lab"]) {
      const key = suggestProjectKey(name);
      expect(createProjectSchema.safeParse({ key, name }).success, `${name} → ${key}`).toBe(true);
    }
  });
});

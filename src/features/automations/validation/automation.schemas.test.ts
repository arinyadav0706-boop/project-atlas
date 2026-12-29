import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  automationConditionSchema,
  createAutomationSchema,
  ruleActionsSchema,
  updateAutomationSchema,
} from "@/features/automations/validation/automation.schemas";

const issues = (r: z.ZodSafeParseResult<unknown>) =>
  r.success ? [] : r.error.issues.map((i) => ({ code: i.code, path: i.path, message: i.message }));

// UPG-7: `.strict()` → `z.strictObject`, `z.ZodTypeAny` → `z.ZodType`,
// `z.ZodIssueCode.custom` → "custom", `message:` → `error:`.
describe("automation schemas (BR-6)", () => {
  it("refuses an unknown key inside a condition", () => {
    expect(issues(automationConditionSchema.safeParse({ kind: "TYPE_IS", types: ["BUG"], extra: 1 }))).toEqual([
      { code: "unrecognized_keys", path: [], message: 'Unrecognized key: "extra"' },
    ]);
  });

  it("refuses an empty selection", () => {
    expect(issues(automationConditionSchema.safeParse({ kind: "HAS_LABEL", labelIds: [] }))).toEqual([
      { code: "too_small", path: ["labelIds"], message: "Pick at least one value." },
    ]);
  });

  it("names the notify action with no person", () => {
    expect(issues(ruleActionsSchema.safeParse([{ kind: "SET_PRIORITY", priority: "HIGH" }, { kind: "NOTIFY", target: "USER" }]))).toEqual([
      { code: "custom", path: [1, "userId"], message: "Choose who to notify." },
    ]);
  });

  it("refuses unknown keys on create and an empty update", () => {
    expect(
      issues(
        createAutomationSchema.safeParse({
          name: "Triage",
          trigger: "ISSUE_CREATED",
          actions: [{ kind: "SET_PRIORITY", priority: "HIGH" }],
          projectId: "p1",
        }),
      ),
    ).toEqual([{ code: "unrecognized_keys", path: [], message: 'Unrecognized key: "projectId"' }]);
    expect(issues(updateAutomationSchema.safeParse({}))).toEqual([
      { code: "custom", path: [], message: "Nothing to update." },
    ]);
  });
});

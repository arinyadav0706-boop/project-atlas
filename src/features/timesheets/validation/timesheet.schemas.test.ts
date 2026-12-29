import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  approveManySchema,
  durationSchema,
  rowInputSchema,
  updateRowSchema,
} from "@/features/timesheets/validation/timesheet.schemas";

const issues = (r: z.ZodSafeParseResult<unknown>) =>
  r.success ? [] : r.error.issues.map((i) => ({ code: i.code, path: i.path, message: i.message }));

// UPG-7: `z.ZodIssueCode.custom` → "custom", `message:` → `error:`.
describe("timesheet schemas (37 §7)", () => {
  it("parses a duration or explains the formats", () => {
    expect(durationSchema.parse("1h 30m")).toBe(90);
    expect(issues(durationSchema.safeParse("soon"))).toEqual([
      { code: "custom", path: [], message: "Enter a duration like 1:30, 1.5, 1h 30m or 90m (up to 24h)." },
    ]);
  });

  it("keeps both row rules, in order", () => {
    expect(issues(rowInputSchema.safeParse({ issueId: "i1", activityId: "a1", projectId: "p1" }))).toEqual([
      { code: "custom", path: [], message: "Choose an issue or an activity." },
      { code: "custom", path: [], message: "Project and client tags apply to activities only." },
    ]);
    expect(issues(updateRowSchema.safeParse({ issueId: "i1", activityId: "a1", expectedVersion: 0 }))).toEqual([
      { code: "custom", path: [], message: "Choose an issue or an activity, not both." },
    ]);
  });

  it("refuses the same timesheet twice in a bulk approve", () => {
    const item = { timesheetId: "t1", round: 1 };
    expect(issues(approveManySchema.safeParse({ items: [item, item] }))).toEqual([
      { code: "custom", path: ["items"], message: "Each timesheet can be listed once." },
    ]);
  });
});

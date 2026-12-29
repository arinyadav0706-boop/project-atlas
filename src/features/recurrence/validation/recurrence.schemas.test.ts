import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  createRecurrenceSchema,
  updateRecurrenceSchema,
} from "@/features/recurrence/validation/recurrence.schemas";

// zod 4 applies `.default()` even after `.optional()`; the update schema must
// return only the keys that were sent, or a pause toggle resets the schedule.
describe("updateRecurrenceSchema", () => {
  it("returns only the keys sent", () => {
    expect(updateRecurrenceSchema.parse({ active: false })).toEqual({ active: false });
    expect(updateRecurrenceSchema.parse({ title: "Renamed" })).toEqual({ title: "Renamed" });
  });

  it("still tidies weekdays when they are sent", () => {
    expect(updateRecurrenceSchema.parse({ weekdays: [3, 1, 3] })).toEqual({ weekdays: [1, 3] });
  });

  it("rejects unknown keys", () => {
    expect(updateRecurrenceSchema.safeParse({ bogus: 1 }).success).toBe(false);
  });
});

describe("createRecurrenceSchema", () => {
  it("fills in the defaults the form may leave out", () => {
    const parsed = createRecurrenceSchema.parse({
      name: "Weekly sync",
      startsOn: "2026-12-28T00:00:00.000Z",
      title: "Prepare the sync",
    });
    expect(parsed).toMatchObject({
      mode: "FIXED_SCHEDULE",
      frequency: "WEEKLY",
      interval: 1,
      weekdays: [],
      timeOfDay: 540,
      timeZone: "UTC",
      skipWeekends: false,
      skipIfOpen: false,
      type: "TASK",
      priority: "MEDIUM",
    });
  });
});

// UPG-7: `z.ZodIssueCode.custom` → "custom", `z.string().datetime()` →
// `z.iso.datetime()`, `.strict()` → `z.strictObject`. Same issues, same order.
describe("recurrence issues after the zod 4 API swap", () => {
  const issues = (r: z.ZodSafeParseResult<unknown>) =>
    r.success ? [] : r.error.issues.map((i) => ({ code: i.code, path: i.path, message: i.message }));
  const valid = { name: "Weekly sync", startsOn: "2026-12-28T00:00:00.000Z", title: "Prepare the sync" };

  it("keeps the cross-field messages and paths", () => {
    expect(
      issues(
        createRecurrenceSchema.safeParse({
          ...valid,
          mode: "AFTER_COMPLETION",
          endsOn: "2026-12-01T00:00:00Z",
        }),
      ),
    ).toEqual([
      { code: "custom", path: ["intervalDays"], message: "Say how many days after completion the next one should appear." },
      { code: "custom", path: ["endsOn"], message: "The end date has to be after the start date." },
    ]);
  });

  it("takes a UTC datetime and refuses an offset or a bare date", () => {
    expect(createRecurrenceSchema.safeParse(valid).success).toBe(true);
    expect(issues(createRecurrenceSchema.safeParse({ ...valid, startsOn: "2026-12-28T00:00:00+05:30" }))).toEqual([
      { code: "invalid_format", path: ["startsOn"], message: "Invalid ISO datetime" },
    ]);
    expect(issues(updateRecurrenceSchema.safeParse({ endsOn: "2026-12-28" }))).toEqual([
      { code: "invalid_format", path: ["endsOn"], message: "Invalid ISO datetime" },
    ]);
  });

  it("names the unknown key on create and update", () => {
    expect(issues(createRecurrenceSchema.safeParse({ ...valid, bogus: 1 }))).toEqual([
      { code: "unrecognized_keys", path: [], message: 'Unrecognized key: "bogus"' },
    ]);
    expect(issues(updateRecurrenceSchema.safeParse({ active: true, bogus: 1 }))).toEqual([
      { code: "unrecognized_keys", path: [], message: 'Unrecognized key: "bogus"' },
    ]);
  });
});

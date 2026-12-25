import { describe, expect, it } from "vitest";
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

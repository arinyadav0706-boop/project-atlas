import { z } from "zod";
import { isIsoDay } from "@/shared/lib/org-day";

// My Day inputs (40_my_day §Validation), shared by the panel and the routes.

export const MY_DAY_LIMIT = 50;

// An id is never free text, but a NUL in one reaches Postgres as a 500.
const id = z
  .string()
  .min(1)
  .max(64)
  .refine((s) => !s.includes("\u0000"), "An id can't contain a NUL (\\0) character.");
const uniqueIds = (ids: string[]) => new Set(ids).size === ids.length;

/** `today`, or a real calendar date. */
export const myDayDateSchema = z.union([
  z.literal("today"),
  z.string().refine(isIsoDay, "Use today or a YYYY-MM-DD date."),
]);

export const addMyDayItemSchema = z.strictObject({ issueId: id });

export const reorderMyDaySchema = z.strictObject({
  itemIds: z.array(id).min(1).max(MY_DAY_LIMIT).refine(uniqueIds, "Each item can appear once."),
});

export const tickMyDayItemSchema = z.strictObject({ done: z.boolean() });

export const carryOverSchema = z.strictObject({
  issueIds: z.array(id).min(1).max(MY_DAY_LIMIT).refine(uniqueIds, "Each issue can appear once.").optional(),
});

export type MyDayDateParam = z.infer<typeof myDayDateSchema>;
export type AddMyDayItemInput = z.infer<typeof addMyDayItemSchema>;
export type ReorderMyDayInput = z.infer<typeof reorderMyDaySchema>;
export type TickMyDayItemInput = z.infer<typeof tickMyDayItemSchema>;
export type CarryOverInput = z.infer<typeof carryOverSchema>;

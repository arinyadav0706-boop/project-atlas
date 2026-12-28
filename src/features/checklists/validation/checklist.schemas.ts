import { z } from "zod";
import { MAX_CHECKLIST_ITEMS, MAX_CHECKLIST_TEXT } from "@/features/checklists/types/checklist.types";

// One schema per action, shared client/server (Coding Standards §3).
// Constraints from docs/02_Modules/41_checklists.md §7.

// The limits are in the checklist types so the issue page reads them without
// loading zod (PERF-26); re-exported for the service.
export { MAX_CHECKLIST_ITEMS, MAX_CHECKLIST_TEXT };

/**
 * BR-4: one line of plain text. Line breaks are folded rather than refused,
 * because they arrive from pastes, and a paste that fails over a newline the
 * person can't see is worse than a space.
 */
export const checklistTextSchema = z
  .string()
  // Postgres text can't hold a NUL; refused here as a 400, not a 500 there.
  .refine((s) => !s.includes("\u0000"), "An item can't contain a NUL (\\0) character.")
  .transform((s) => s.replace(/\s*[\r\n]+\s*/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, "An item needs some text.")
      .max(MAX_CHECKLIST_TEXT, `An item can be at most ${MAX_CHECKLIST_TEXT} characters.`),
  );

export const createChecklistItemSchema = z.object({ text: checklistTextSchema });

/**
 * SUB-11: several items in one add, in order — a multi-line paste, one item per
 * line. Each line is an item's text by the same rule; all are added or none
 * (BR-3), so the list is capped here too.
 */
export const createChecklistItemsSchema = z.object({
  texts: z
    .array(checklistTextSchema)
    .min(1, "Send at least one item.")
    .max(
      MAX_CHECKLIST_ITEMS,
      `A checklist holds at most ${MAX_CHECKLIST_ITEMS} items. Anything bigger belongs in subtasks.`,
    ),
});

export const updateChecklistItemSchema = z
  .object({
    text: checklistTextSchema.optional(),
    done: z.boolean().optional(),
  })
  .refine((v) => v.text !== undefined || v.done !== undefined, {
    message: "Send the new text, the done state, or both.",
  });

/** BR-7: where the item should end up. Past the end means "last". */
export const moveChecklistItemSchema = z.object({
  toIndex: z.number().int().min(0),
});

export type CreateChecklistItemInput = z.infer<typeof createChecklistItemSchema>;
export type CreateChecklistItemsInput = z.infer<typeof createChecklistItemsSchema>;
export type UpdateChecklistItemInput = z.infer<typeof updateChecklistItemSchema>;
export type MoveChecklistItemInput = z.infer<typeof moveChecklistItemSchema>;

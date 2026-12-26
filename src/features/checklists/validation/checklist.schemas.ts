import { z } from "zod";

// One schema per action, shared client/server (Coding Standards §3).
// Constraints from docs/02_Modules/41_checklists.md §7.

/** BR-3: past this it is a plan, and belongs in subtasks or issues. */
export const MAX_CHECKLIST_ITEMS = 100;
/** BR-4. The column is VARCHAR(500) too. */
export const MAX_CHECKLIST_TEXT = 500;

/**
 * BR-4: one line of plain text. Line breaks are folded rather than refused,
 * because they arrive from pastes, and a paste that fails over a newline the
 * person can't see is worse than a space.
 */
export const checklistTextSchema = z
  .string()
  .transform((s) => s.replace(/\s*[\r\n]+\s*/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, "An item needs some text.")
      .max(MAX_CHECKLIST_TEXT, `An item can be at most ${MAX_CHECKLIST_TEXT} characters.`),
  );

export const createChecklistItemSchema = z.object({ text: checklistTextSchema });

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
export type UpdateChecklistItemInput = z.infer<typeof updateChecklistItemSchema>;
export type MoveChecklistItemInput = z.infer<typeof moveChecklistItemSchema>;

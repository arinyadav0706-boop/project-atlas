import { z } from "zod";
import {
  LABEL_PAGE_MAX,
  LABEL_PAGE_SIZE,
  LABEL_SELECTED_MAX,
  LABEL_TABLE_SIZE,
  LABEL_TABLE_SIZES,
} from "@/features/labels/types/label.types";

// One schema per action, shared client/server (Coding Standards §7). Names are
// trimmed and length-bounded; colors are strict #RRGGBB so chips render safely
// (no arbitrary CSS injected via the color field).
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const labelNameSchema = z
  .string()
  .trim()
  .min(1, "A label needs a name.")
  .max(50, "Keep label names under 50 characters.");

export const labelColorSchema = z
  .string()
  .regex(HEX_COLOR, "Color must be a hex value like #2563EB.");

export const createLabelSchema = z.object({
  name: labelNameSchema,
  color: labelColorSchema,
});

export const updateLabelSchema = z
  .object({
    name: labelNameSchema.optional(),
    color: labelColorSchema.optional(),
  })
  .refine((v) => v.name !== undefined || v.color !== undefined, {
    error: "Nothing to update.",
  });

// Replace the full set of labels on an issue (idempotent PUT, BR-1).
export const setIssueLabelsSchema = z.object({
  labelIds: z.array(z.string().min(1)).max(50),
});

// Postgres refuses a NUL byte in text (22021); a bad request, not a 500.
const labelSearchSchema = z
  .string()
  .trim()
  .max(50)
  .refine((q) => !q.includes("\u0000"), "Search can't contain a NUL character.");

// GET /labels (17_labels BR-9, FILT-29).
export const labelListQuerySchema = z.object({
  q: labelSearchSchema.optional(),
  take: z.coerce.number().int().min(1).max(LABEL_PAGE_MAX).default(LABEL_PAGE_SIZE),
  // Comma-separated, as a filter or an issue holds them: "a,b".
  ids: z
    .string()
    .max(LABEL_SELECTED_MAX * 64)
    .transform((raw) => [...new Set(raw.split(",").map((id) => id.trim()).filter(Boolean))])
    .pipe(z.array(z.string().max(64)).max(LABEL_SELECTED_MAX))
    .optional(),
});

// The Settings → Labels URL (BR-10). A hand-edited value reads the default
// rather than an error page: it is a page address, not an API call.
export const labelTableQuerySchema = z.object({
  q: labelSearchSchema.optional().catch(undefined),
  page: z.coerce.number().int().min(1).default(1).catch(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine((n) => (LABEL_TABLE_SIZES as readonly number[]).includes(n))
    .default(LABEL_TABLE_SIZE)
    .catch(LABEL_TABLE_SIZE),
});

export type LabelListQuery = z.infer<typeof labelListQuerySchema>;
export type LabelTableQuery = z.infer<typeof labelTableQuerySchema>;
export type CreateLabelInput = z.infer<typeof createLabelSchema>;
export type UpdateLabelInput = z.infer<typeof updateLabelSchema>;
export type SetIssueLabelsInput = z.infer<typeof setIssueLabelsSchema>;

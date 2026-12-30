import { z } from "zod";
import { ISSUE_SORTS } from "@/features/issues/types/issue-sort.types";
import { issueFilterSchema } from "@/features/issues/validation/issue-filter.schemas";
import { groupOffsetSchema } from "@/features/issues/validation/issue.schemas";
import {
  MAX_VIEW_NAME_LENGTH,
  SAVED_VIEW_GROUPS,
  SAVED_VIEW_PAGE_MAX,
  SAVED_VIEW_IDS_MAX,
  SAVED_VIEW_PAGE_SIZE,
} from "@/features/saved-views/types/saved-view.types";

// One schema per action, shared client/server (Coding Standards §3).
// Constraints from docs/02_Modules/22_saved_views.md §7.

export const savedViewSort = z.enum(ISSUE_SORTS);

export const savedViewVisibility = z.enum(["PRIVATE", "SHARED"]);

/** Null is the flat list (ADR-0099). */
export const savedViewGroup = z.enum(SAVED_VIEW_GROUPS);

// In the view types so the page reads it without loading zod (PERF-26).
export { MAX_VIEW_NAME_LENGTH };

// The filter is validated with the SAME schema the query string uses (BR-7), so
// a view can never hold a filter the ad-hoc list could not express.
export const createSavedViewSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(MAX_VIEW_NAME_LENGTH),
  filter: issueFilterSchema,
  sort: savedViewSort.default("UPDATED_DESC"),
  group: savedViewGroup.nullable().default(null),
  visibility: savedViewVisibility.default("PRIVATE"),
});

// GET /saved-views (BR-16a, FILT-29).
export const savedViewListQuerySchema = z.object({
  // Postgres refuses a NUL byte in text (22021); a bad request, not a 500.
  q: z
    .string()
    .trim()
    .max(MAX_VIEW_NAME_LENGTH)
    .refine((q) => !q.includes("\u0000"), "Search can't contain a NUL character.")
    .optional(),
  take: z.coerce.number().int().min(1).max(SAVED_VIEW_PAGE_MAX).default(SAVED_VIEW_PAGE_SIZE),
  // Comma-separated: a picker's chosen view, named past the page (FILT-32).
  ids: z
    .string()
    .max(SAVED_VIEW_IDS_MAX * 64)
    .transform((raw) => [...new Set(raw.split(",").map((id) => id.trim()).filter(Boolean))])
    .pipe(z.array(z.string().max(64)).max(SAVED_VIEW_IDS_MAX))
    .optional(),
});

export type SavedViewListQuery = z.infer<typeof savedViewListQuerySchema>;

export const updateSavedViewSchema = z.object({
  name: z.string().trim().min(1).max(MAX_VIEW_NAME_LENGTH).optional(),
  filter: issueFilterSchema.optional(),
  sort: savedViewSort.optional(),
  group: savedViewGroup.nullable().optional(),
  visibility: savedViewVisibility.optional(),
});

// `group` may be left out by in-process callers; the schema defaults it to null.
export type CreateSavedViewInput = Omit<z.infer<typeof createSavedViewSchema>, "group"> & {
  group?: z.infer<typeof savedViewGroup> | null;
};
export type UpdateSavedViewInput = z.infer<typeof updateSavedViewSchema>;

/**
 * Parse a filter that came out of the database (BR-8).
 *
 * A stored filter is JSON and Postgres cannot enforce its shape, so it is
 * re-validated on the way out. Anything that fails — a field removed in a later
 * release, hand-edited data, a partially-written row — yields the empty filter
 * and a flag, never a throw. A saved view that has rotted must still open, or
 * its owner has no way to repair it.
 *
 * Unknown keys are stripped rather than preserved: Zod objects are
 * strip-by-default, and that is deliberate here. Round-tripping a key the code
 * no longer understands would let a downgrade resurrect it.
 */
export function parseStoredFilter(value: unknown): {
  filter: z.infer<typeof issueFilterSchema>;
  corrupt: boolean;
} {
  const result = issueFilterSchema.safeParse(value);
  return result.success
    ? { filter: result.data, corrupt: false }
    : { filter: {}, corrupt: true };
}

/**
 * The workspace's grouped read (ADR-0099): `by` is required; `key` names one
 * group to page through (a user id, a priority, or "none" for Unassigned);
 * `groupOffset` skips the groups already shown (FILT-14).
 */
export const issueGroupsQuerySchema = z.object({
  by: savedViewGroup,
  key: z.string().trim().min(1).max(64).optional(),
  groupOffset: groupOffsetSchema,
});

/** `?group=` on the workspace's address: anything but the two words is flat. */
export function parseGroupParam(raw: string | null | undefined): z.infer<typeof savedViewGroup> | null {
  const parsed = savedViewGroup.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

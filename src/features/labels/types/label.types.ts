// DTOs returned to the client — never the raw Prisma model.

// A label as shown in pickers, chips, and filters. `canManage` is resolved
// server-side (org ADMIN or a project LEAD) so the UI never guesses who may
// rename/delete (ADR-0018 BR-2).
export interface LabelDto {
  id: string;
  name: string;
  color: string;
}

// GET /labels (FILT-29). The limits live here, not in the zod schema, so the
// pickers read them without loading zod (PERF-26).
export const LABEL_PAGE_SIZE = 50;
export const LABEL_PAGE_MAX = 100;
/** Ids a caller can ask to have named: an issue or a filter holds at most 50. */
export const LABEL_SELECTED_MAX = 50;

export interface LabelListDto {
  /** By name. A page from GET /labels; every label from the server-side full read. */
  items: LabelDto[];
  /** The page was cut at its size: a picker searches the server (17_labels BR-9). */
  hasMore: boolean;
  // Whether the viewer may create labels (any org member, BR-1).
  canCreate: boolean;
  // Whether the viewer may rename/recolor/delete labels (BR-2).
  canManage: boolean;
}

// Project Settings → Labels (17_labels BR-10, FILT-32): a management table,
// paged on the server like Admin → Users.
export const LABEL_TABLE_SIZES = [10, 25, 50] as const;
export const LABEL_TABLE_SIZE = 10;

export interface LabelTableDto {
  /** One page, by name. */
  items: LabelDto[];
  /** How many labels match `q`. */
  total: number;
  /** The page read: past the last reads the last. */
  page: number;
  pageSize: number;
  /** The words the page answers ("" for none). */
  q: string;
  canCreate: boolean;
  canManage: boolean;
}

import { z } from "zod";
import {
  EPIC_PAGE_MAX,
  EPIC_PAGE_SIZE,
  EPIC_QUERY_MAX,
  EPIC_SELECTED_MAX,
} from "@/features/issues/types/issue.types";

// GET /projects/{projectId}/epics (PERF-30, 04_issues BR-4c).

export const epicListQuerySchema = z.object({
  // Postgres refuses a NUL byte in text (22021); a bad request, not a 500.
  q: z
    .string()
    .trim()
    .max(EPIC_QUERY_MAX)
    .refine((q) => !q.includes("\u0000"), "Search can't contain a NUL character.")
    .optional(),
  take: z.coerce.number().int().min(1).max(EPIC_PAGE_MAX).default(EPIC_PAGE_SIZE),
  // Comma-separated, as a filter or a field holds them: "a,b".
  ids: z
    .string()
    .max(EPIC_SELECTED_MAX * 64)
    .transform((raw) => [...new Set(raw.split(",").map((id) => id.trim()).filter(Boolean))])
    .pipe(z.array(z.string().max(64)).max(EPIC_SELECTED_MAX))
    .optional(),
});

export type EpicListQuery = z.infer<typeof epicListQuerySchema>;

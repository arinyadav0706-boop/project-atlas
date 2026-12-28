import { z } from "zod";
import { PEOPLE_PAGE_MAX, PEOPLE_PAGE_SIZE, PEOPLE_QUERY_MAX } from "@/features/people/types/people.types";

// GET /people (ADR-0101). One schema for the route and the picker's query.

// The limits are in the people types so the picker reads them without
// loading zod (PERF-26); re-exported for the route.
export { PEOPLE_PAGE_SIZE, PEOPLE_PAGE_MAX, PEOPLE_QUERY_MAX };

export const peopleQuerySchema = z.object({
  // Postgres refuses a NUL byte in text (22021), which would surface as a 500;
  // no one types one, so it's a bad request rather than something to clean up.
  q: z
    .string()
    .trim()
    .max(PEOPLE_QUERY_MAX)
    .refine((q) => !q.includes("\u0000"), "Search can't contain a NUL character.")
    .optional(),
  cursor: z.string().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(PEOPLE_PAGE_MAX).default(PEOPLE_PAGE_SIZE),
  projectId: z.string().min(1).max(64).optional(),
});

export type PeopleQuery = z.infer<typeof peopleQuerySchema>;

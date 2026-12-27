import { z } from "zod";
import { PEOPLE_PAGE_MAX, PEOPLE_PAGE_SIZE, PEOPLE_QUERY_MAX } from "@/features/people/types/people.types";

// GET /people (ADR-0101). One schema for the route and the picker's query.

// The limits are in the people types so the picker reads them without
// loading zod (PERF-26); re-exported for the route.
export { PEOPLE_PAGE_SIZE, PEOPLE_PAGE_MAX, PEOPLE_QUERY_MAX };

export const peopleQuerySchema = z.object({
  q: z.string().trim().max(PEOPLE_QUERY_MAX).optional(),
  cursor: z.string().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(PEOPLE_PAGE_MAX).default(PEOPLE_PAGE_SIZE),
  projectId: z.string().min(1).max(64).optional(),
});

export type PeopleQuery = z.infer<typeof peopleQuerySchema>;

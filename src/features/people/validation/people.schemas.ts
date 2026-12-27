import { z } from "zod";

// GET /people (ADR-0101). One schema for the route and the picker's query.

export const PEOPLE_PAGE_SIZE = 20;
export const PEOPLE_PAGE_MAX = 50;
export const PEOPLE_QUERY_MAX = 100;

export const peopleQuerySchema = z.object({
  q: z.string().trim().max(PEOPLE_QUERY_MAX).optional(),
  cursor: z.string().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(PEOPLE_PAGE_MAX).default(PEOPLE_PAGE_SIZE),
  projectId: z.string().min(1).max(64).optional(),
});

export type PeopleQuery = z.infer<typeof peopleQuerySchema>;

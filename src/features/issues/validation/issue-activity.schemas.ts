import { z } from "zod";
import { ACTIVITY_FILTERS } from "@/features/issues/types/issue-activity.types";

export const ACTIVITY_PAGE_SIZE = 20;
export const ACTIVITY_MAX_PAGE_SIZE = 50;

export const issueActivityQuerySchema = z.object({
  type: z.enum(ACTIVITY_FILTERS).default("all"),
  cursor: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ACTIVITY_MAX_PAGE_SIZE)
    .default(ACTIVITY_PAGE_SIZE),
});

export type IssueActivityQuery = z.infer<typeof issueActivityQuerySchema>;

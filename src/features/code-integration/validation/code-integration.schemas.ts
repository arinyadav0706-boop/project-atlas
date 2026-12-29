import { z } from "zod";
import { CODE_PROVIDERS } from "@/features/code-integration/lib/provider";
import { backfillWindowSchema } from "@/features/code-integration/validation/backfill.schemas";

// One schema per action, shared client/server (Coding Standards §3).

export const createConnectionSchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(1, "Give the connection a name.")
      .max(60, "Keep the name under 60 characters."),
    provider: z.enum(CODE_PROVIDERS).default("GITLAB"),
    /** Self-managed GitLab is the common case, so the host is asked for. */
    baseUrl: z.string().trim().check(z.url("That is not a valid URL.")),
  });

export const updateConnectionSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(60).optional(),
    baseUrl: z.string().trim().check(z.url()).optional(),
    active: z.boolean().optional(),
    /** Null switches the on-merge transition off again. */
    onMergeStatusId: z.string().trim().min(1).nullable().optional(),
    /** The backfill window for the next run (35/BR-9, ADR-0081 §5). */
    backfillDays: backfillWindowSchema.shape.backfillDays.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { error: "Nothing to update." });

export const CODE_LINK_PAGE_SIZE = 10;

/** The query string of the paged `GET /issues/{issueId}/code-links` (BR-16). */
export const codeLinkPageQuerySchema = z.object({
  kind: z.enum(["MERGE_REQUEST", "BRANCH", "COMMIT"]).optional(),
  // Trimmed to nothing means "no search", not "match the empty string".
  q: z
    .string()
    .trim()
    .max(200)
    // zod 4: optional() after the transform keeps the key optional in the output.
    .transform((v) => (v ? v : undefined))
    .optional(),
  repository: z
    .string()
    .trim()
    .max(255)
    .transform((v) => (v ? v : undefined))
    .optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(CODE_LINK_PAGE_SIZE),
});

/**
 * Any of these on the query string switches the response to a page. Without
 * them the route keeps its original bare-array shape for existing callers.
 */
export const CODE_LINK_PAGE_PARAMS = codeLinkPageQuerySchema.keyof().options;

export type CodeLinkPageQuery = z.infer<typeof codeLinkPageQuerySchema>;
export type CreateConnectionInput = z.infer<typeof createConnectionSchema>;
export type UpdateConnectionInput = z.infer<typeof updateConnectionSchema>;

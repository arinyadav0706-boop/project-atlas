import { z } from "zod";
import { createProjectSchema } from "@/features/projects/validation/project.schemas";
import { PROJECT_REQUEST_STATUSES, REQUEST_REASON_MAX } from "@/features/projects/types/project-request.types";

// Project requests (03_projects §Validation, ADR-0090). Shared by the forms
// (zodResolver) and the routes — one schema per action.

// In the request types so the screens read them without loading zod
// (PERF-26); re-exported for the routes.
export { PROJECT_REQUEST_STATUSES, REQUEST_REASON_MAX };

export const createProjectRequestSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  // A suggestion: empty means "the reviewer picks".
  key: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9]{1,9}$/, "Use 2–10 capital letters or digits, starting with a letter")
    .optional()
    .or(z.literal("")),
  reason: z
    .string()
    .trim()
    .min(1, "Say why you need it")
    .max(REQUEST_REASON_MAX, `At most ${REQUEST_REASON_MAX} characters`),
});

// Approving submits the create form itself (BR-19), so it is that schema.
export const approveProjectRequestSchema = createProjectSchema;

export const declineProjectRequestSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(REQUEST_REASON_MAX, `At most ${REQUEST_REASON_MAX} characters`)
    .optional(),
});

export const PROJECT_REQUEST_PAGE_SIZE = 25;

export const projectRequestListQuerySchema = z.object({
  view: z.enum(["mine", "review"]).default("mine"),
  status: z.enum(PROJECT_REQUEST_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(PROJECT_REQUEST_PAGE_SIZE),
});

export type CreateProjectRequestInput = z.infer<typeof createProjectRequestSchema>;
export type ApproveProjectRequestInput = z.infer<typeof approveProjectRequestSchema>;
export type DeclineProjectRequestInput = z.infer<typeof declineProjectRequestSchema>;
export type ProjectRequestListQuery = z.infer<typeof projectRequestListQuerySchema>;
